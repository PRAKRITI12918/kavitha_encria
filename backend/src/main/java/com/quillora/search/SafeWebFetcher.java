package com.quillora.search;

import com.quillora.config.ResearchSafetyProperties;
import com.quillora.exception.BadRequestException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.UnknownHostException;
import java.net.http.HttpClient;
import java.net.http.HttpHeaders;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

@Component
public class SafeWebFetcher {

    private static final int MAX_REDIRECTS = 3;
    private static final int BUFFER_SIZE = 8192;
    private static final String USER_AGENT = "KavithaResearchBot/1.0 (+http://127.0.0.1)";
    private static final Set<String> TRACKING_PARAMS = Set.of("fbclid", "gclid", "mc_cid", "mc_eid", "ref");

    public record FetchedPage(
            String originalUrl,
            String finalUrl,
            String contentType,
            String body
    ) {
    }

    @FunctionalInterface
    interface DnsResolver {
        InetAddress[] resolve(String host) throws UnknownHostException;
    }

    @FunctionalInterface
    interface HttpTransport {
        TransportResponse send(URI uri, Duration readTimeout) throws IOException, InterruptedException;
    }

    record TransportResponse(
            int statusCode,
            HttpHeaders headers,
            InputStream bodyStream
    ) {
    }

    private final ResearchSafetyProperties safetyProperties;
    private final DnsResolver dnsResolver;
    private final HttpTransport httpTransport;

    @Autowired
    public SafeWebFetcher(ResearchSafetyProperties safetyProperties) {
        this(
                safetyProperties,
                InetAddress::getAllByName,
                buildDefaultTransport(safetyProperties)
        );
    }

    SafeWebFetcher(
            ResearchSafetyProperties safetyProperties,
            DnsResolver dnsResolver,
            HttpTransport httpTransport
    ) {
        this.safetyProperties = safetyProperties;
        this.dnsResolver = dnsResolver;
        this.httpTransport = httpTransport;
    }

    private static HttpTransport buildDefaultTransport(ResearchSafetyProperties props) {
        HttpClient client = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(props.getFetchConnectTimeoutSeconds()))
                .build();
        return (uri, readTimeout) -> {
            HttpRequest request = HttpRequest.newBuilder(uri)
                    .GET()
                    .timeout(readTimeout)
                    .header("User-Agent", USER_AGENT)
                    .header("Accept", "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1")
                    .build();
            HttpResponse<InputStream> response = client.send(request, HttpResponse.BodyHandlers.ofInputStream());
            return new TransportResponse(response.statusCode(), response.headers(), response.body());
        };
    }

    public String canonicalizeAndValidateUrl(String rawUrl) {
        URI uri = parseAndValidatePublicUri(rawUrl);
        return canonicalizeUri(uri);
    }

    public FetchedPage fetch(String rawUrl) {
        URI currentUri = parseAndValidatePublicUri(rawUrl);
        String originalCanonical = canonicalizeUri(currentUri);
        Duration readTimeout = Duration.ofSeconds(safetyProperties.getFetchReadTimeoutSeconds());

        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            verifyPublicHostDns(currentUri.getHost());

            TransportResponse response;
            try {
                response = httpTransport.send(currentUri, readTimeout);
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("Source fetch interrupted");
            } catch (IOException ex) {
                throw new IllegalStateException("Failed to fetch source: " + ex.getMessage(), ex);
            }

            int status = response.statusCode();
            if (isRedirectStatus(status)) {
                tryCloseQuietly(response.bodyStream());
                String location = response.headers() != null
                        ? response.headers().firstValue("Location").orElse(null)
                        : null;
                if (location == null || location.isBlank()) {
                    throw new IllegalStateException("Redirect missing Location header");
                }
                if (hop == MAX_REDIRECTS) {
                    throw new IllegalStateException("Exceeded maximum redirects (" + MAX_REDIRECTS + ")");
                }
                URI nextUri = currentUri.resolve(location.trim());
                currentUri = parseAndValidatePublicUri(nextUri.toString());
                continue;
            }

            if (status < 200 || status >= 300) {
                tryCloseQuietly(response.bodyStream());
                throw new IllegalStateException("Source returned HTTP " + status);
            }

            String rawContentType = response.headers() != null
                    ? response.headers().firstValue("Content-Type").orElse("text/html")
                    : "text/html";
            String mediaType = extractMediaType(rawContentType);
            if (!isAllowedMediaType(mediaType)) {
                tryCloseQuietly(response.bodyStream());
                throw new IllegalStateException("Unsupported source content type: " + mediaType);
            }

            byte[] bytes = readBoundedBytes(response.bodyStream(), safetyProperties.getMaxFetchBytes());
            Charset charset = extractCharset(rawContentType);
            String body = new String(bytes, charset);
            return new FetchedPage(originalCanonical, canonicalizeUri(currentUri), mediaType, body);
        }

        throw new IllegalStateException("Exceeded maximum redirects (" + MAX_REDIRECTS + ")");
    }

    private URI parseAndValidatePublicUri(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new BadRequestException("URL must not be empty");
        }
        String trimmed = rawUrl.trim();
        URI parsed;
        try {
            parsed = new URI(trimmed);
        } catch (URISyntaxException ex) {
            throw new BadRequestException("Invalid URL syntax: " + trimmed);
        }

        String scheme = parsed.getScheme() != null ? parsed.getScheme().toLowerCase(Locale.ROOT) : "";
        if (!"http".equals(scheme) && !"https".equals(scheme)) {
            throw new BadRequestException("Only http and https URLs are allowed");
        }
        if (parsed.getRawUserInfo() != null) {
            throw new BadRequestException("URLs with embedded credentials are not allowed");
        }
        String host = parsed.getHost();
        if (host == null || host.isBlank()) {
            throw new BadRequestException("URL must include a valid host");
        }
        int port = parsed.getPort();
        if (port != -1 && !(("http".equals(scheme) && port == 80) || ("https".equals(scheme) && port == 443))) {
            throw new BadRequestException("Non-standard URL ports are not allowed");
        }

        String lowerHost = host.toLowerCase(Locale.ROOT);
        if ("localhost".equals(lowerHost) || lowerHost.endsWith(".localhost") || lowerHost.endsWith(".local")) {
            throw new BadRequestException("Localhost and local network hosts are not allowed");
        }

        try {
            return new URI(
                    scheme,
                    null,
                    lowerHost,
                    -1,
                    (parsed.getRawPath() == null || parsed.getRawPath().isEmpty()) ? "/" : parsed.getRawPath(),
                    parsed.getRawQuery(),
                    null
            );
        } catch (URISyntaxException ex) {
            throw new BadRequestException("Invalid URL syntax: " + trimmed);
        }
    }

    private void verifyPublicHostDns(String host) {
        InetAddress[] addresses;
        try {
            addresses = dnsResolver.resolve(host);
        } catch (UnknownHostException ex) {
            throw new IllegalStateException("Could not resolve host: " + host);
        }
        if (addresses == null || addresses.length == 0) {
            throw new IllegalStateException("Could not resolve host: " + host);
        }
        for (InetAddress address : addresses) {
            if (!isPublicIpAddress(address)) {
                throw new BadRequestException("Access to private or internal network addresses is blocked: " + host);
            }
        }
    }

    static boolean isPublicIpAddress(InetAddress address) {
        if (address == null) {
            return false;
        }
        if (address.isAnyLocalAddress()
                || address.isLoopbackAddress()
                || address.isLinkLocalAddress()
                || address.isSiteLocalAddress()
                || address.isMulticastAddress()) {
            return false;
        }

        if (address instanceof Inet4Address ipv4) {
            byte[] b = ipv4.getAddress();
            int b0 = b[0] & 0xFF;
            int b1 = b[1] & 0xFF;
            // 0.0.0.0/8
            if (b0 == 0) return false;
            // 10.0.0.0/8
            if (b0 == 10) return false;
            // 100.64.0.0/10 (CGNAT)
            if (b0 == 100 && b1 >= 64 && b1 <= 127) return false;
            // 127.0.0.0/8
            if (b0 == 127) return false;
            // 169.254.0.0/16
            if (b0 == 169 && b1 == 254) return false;
            // 172.16.0.0/12
            if (b0 == 172 && b1 >= 16 && b1 <= 31) return false;
            // 192.168.0.0/16
            if (b0 == 192 && b1 == 168) return false;
            // 198.18.0.0/15 (benchmarking)
            if (b0 == 198 && (b1 == 18 || b1 == 19)) return false;
            // 224.0.0.0/4 (multicast/reserved)
            if (b0 >= 224) return false;
            return true;
        }

        if (address instanceof Inet6Address ipv6) {
            byte[] b = ipv6.getAddress();
            // fc00::/7 (Unique Local Addresses)
            if ((b[0] & 0xFE) == 0xFC) {
                return false;
            }
            return true;
        }

        return false;
    }

    private String canonicalizeUri(URI uri) {
        String path = uri.getRawPath();
        if (path == null || path.isEmpty()) {
            path = "/";
        } else if (path.length() > 1 && path.endsWith("/")) {
            path = path.substring(0, path.length() - 1);
        }

        String query = uri.getRawQuery();
        String filteredQuery = null;
        if (query != null && !query.isBlank()) {
            List<String> kept = Arrays.stream(query.split("&"))
                    .filter(part -> !part.isBlank())
                    .filter(part -> {
                        int eq = part.indexOf('=');
                        String key = (eq >= 0 ? part.substring(0, eq) : part).toLowerCase(Locale.ROOT);
                        return !key.startsWith("utm_") && !TRACKING_PARAMS.contains(key);
                    })
                    .collect(Collectors.toList());
            if (!kept.isEmpty()) {
                filteredQuery = String.join("&", kept);
            }
        }

        try {
            return new URI(uri.getScheme(), null, uri.getHost(), -1, path, filteredQuery, null).toString();
        } catch (URISyntaxException ex) {
            return uri.toString();
        }
    }

    private byte[] readBoundedBytes(InputStream stream, int maxBytes) {
        if (stream == null) {
            return new byte[0];
        }
        try (InputStream in = stream; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[BUFFER_SIZE];
            int total = 0;
            int read;
            while ((read = in.read(buf)) != -1) {
                total += read;
                if (total > maxBytes) {
                    throw new IllegalStateException("Source exceeds maximum size limit of " + maxBytes + " bytes");
                }
                out.write(buf, 0, read);
            }
            return out.toByteArray();
        } catch (IOException ex) {
            throw new IllegalStateException("Failed reading source body: " + ex.getMessage(), ex);
        }
    }

    private boolean isRedirectStatus(int status) {
        return status == 301 || status == 302 || status == 303 || status == 307 || status == 308;
    }

    private String extractMediaType(String contentType) {
        int semi = contentType.indexOf(';');
        String base = semi >= 0 ? contentType.substring(0, semi) : contentType;
        return base.trim().toLowerCase(Locale.ROOT);
    }

    private boolean isAllowedMediaType(String mediaType) {
        return "text/html".equals(mediaType)
                || "application/xhtml+xml".equals(mediaType)
                || "text/plain".equals(mediaType);
    }

    private Charset extractCharset(String contentType) {
        for (String part : contentType.split(";")) {
            String trimmed = part.trim();
            if (trimmed.toLowerCase(Locale.ROOT).startsWith("charset=")) {
                String name = trimmed.substring("charset=".length()).replace("\"", "").trim();
                try {
                    return Charset.forName(name);
                } catch (Exception ignored) {
                    return StandardCharsets.UTF_8;
                }
            }
        }
        return StandardCharsets.UTF_8;
    }

    private void tryCloseQuietly(InputStream stream) {
        if (stream != null) {
            try {
                stream.close();
            } catch (IOException ignored) {
            }
        }
    }
}
