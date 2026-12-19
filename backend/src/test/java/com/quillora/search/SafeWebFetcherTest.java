package com.quillora.search;

import com.quillora.config.ResearchSafetyProperties;
import com.quillora.exception.BadRequestException;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.net.InetAddress;
import java.net.http.HttpHeaders;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SafeWebFetcherTest {

    private ResearchSafetyProperties props() {
        ResearchSafetyProperties props = new ResearchSafetyProperties();
        props.setMaxFetchBytes(2048);
        return props;
    }

    @Test
    void blocksUnsafeSchemesPortsLocalhostAndPrivateIpAddresses() {
        SafeWebFetcher fetcher = new SafeWebFetcher(
                props(),
                host -> new InetAddress[]{InetAddress.getByAddress(host, new byte[]{93, (byte) 184, (byte) 216, 34})},
                (uri, timeout) -> new SafeWebFetcher.TransportResponse(200, HttpHeaders.of(Map.of(), (a, b) -> true), null)
        );

        assertThrows(BadRequestException.class, () -> fetcher.canonicalizeAndValidateUrl("file:///etc/passwd"));
        assertThrows(BadRequestException.class, () -> fetcher.canonicalizeAndValidateUrl("http://user:pass@example.com/"));
        assertThrows(BadRequestException.class, () -> fetcher.canonicalizeAndValidateUrl("http://localhost:8080/api/health"));
        assertThrows(BadRequestException.class, () -> fetcher.canonicalizeAndValidateUrl("https://example.com:8443/docs"));

        SafeWebFetcher metadataSsrfFetcher = new SafeWebFetcher(
                props(),
                host -> new InetAddress[]{InetAddress.getByAddress(host, new byte[]{(byte) 169, (byte) 254, (byte) 169, (byte) 254})},
                (uri, timeout) -> new SafeWebFetcher.TransportResponse(200, HttpHeaders.of(Map.of(), (a, b) -> true), null)
        );
        assertThrows(BadRequestException.class, () -> metadataSsrfFetcher.fetch("https://metadata.example/latest"));

        SafeWebFetcher rfc1918Fetcher = new SafeWebFetcher(
                props(),
                host -> new InetAddress[]{InetAddress.getByAddress(host, new byte[]{10, 0, 0, 12})},
                (uri, timeout) -> new SafeWebFetcher.TransportResponse(200, HttpHeaders.of(Map.of(), (a, b) -> true), null)
        );
        assertThrows(BadRequestException.class, () -> rfc1918Fetcher.fetch("https://internal.example/docs"));
    }

    @Test
    void blocksRedirectsIntoPrivateNetworksAndEnforcesSizeAndContentTypeLimits() {
        SafeWebFetcher redirectSsrf = new SafeWebFetcher(
                props(),
                host -> {
                    if ("127.0.0.1".equals(host) || "evil.internal".equals(host)) {
                        return new InetAddress[]{InetAddress.getByAddress(host, new byte[]{127, 0, 0, 1})};
                    }
                    return new InetAddress[]{InetAddress.getByAddress(host, new byte[]{93, (byte) 184, (byte) 216, 34})};
                },
                (uri, timeout) -> new SafeWebFetcher.TransportResponse(
                        302,
                        HttpHeaders.of(Map.of("Location", List.of("http://127.0.0.1:8080/api/preferences")), (a, b) -> true),
                        new ByteArrayInputStream(new byte[0])
                )
        );
        assertThrows(BadRequestException.class, () -> redirectSsrf.fetch("https://public.example/guide"));

        SafeWebFetcher oversizedFetcher = new SafeWebFetcher(
                props(),
                host -> new InetAddress[]{InetAddress.getByAddress(host, new byte[]{93, (byte) 184, (byte) 216, 34})},
                (uri, timeout) -> new SafeWebFetcher.TransportResponse(
                        200,
                        HttpHeaders.of(Map.of("Content-Type", List.of("text/html; charset=utf-8")), (a, b) -> true),
                        new ByteArrayInputStream("x".repeat(3000).getBytes(StandardCharsets.UTF_8))
                )
        );
        IllegalStateException sizeEx = assertThrows(IllegalStateException.class,
                () -> oversizedFetcher.fetch("https://public.example/large"));
        assertTrue(sizeEx.getMessage().contains("size limit"));

        SafeWebFetcher binaryFetcher = new SafeWebFetcher(
                props(),
                host -> new InetAddress[]{InetAddress.getByAddress(host, new byte[]{93, (byte) 184, (byte) 216, 34})},
                (uri, timeout) -> new SafeWebFetcher.TransportResponse(
                        200,
                        HttpHeaders.of(Map.of("Content-Type", List.of("application/pdf")), (a, b) -> true),
                        new ByteArrayInputStream(new byte[]{1, 2, 3})
                )
        );
        assertThrows(IllegalStateException.class, () -> binaryFetcher.fetch("https://public.example/spec.pdf"));
    }

    @Test
    void canonicalizesTrackingParamsAndFetchesPublicHtml() {
        SafeWebFetcher fetcher = new SafeWebFetcher(
                props(),
                host -> new InetAddress[]{InetAddress.getByAddress(host, new byte[]{93, (byte) 184, (byte) 216, 34})},
                (uri, timeout) -> new SafeWebFetcher.TransportResponse(
                        200,
                        HttpHeaders.of(Map.of("Content-Type", List.of("text/html; charset=utf-8")), (a, b) -> true),
                        new ByteArrayInputStream("<html><body><main><p>Hello Collections</p></main></body></html>".getBytes(StandardCharsets.UTF_8))
                )
        );

        String canonical = fetcher.canonicalizeAndValidateUrl("HTTPS://DOCS.Oracle.com/javase/tutorial/?utm_source=x&id=1#top");
        assertEquals("https://docs.oracle.com/javase/tutorial?id=1", canonical);

        SafeWebFetcher.FetchedPage page = fetcher.fetch(canonical);
        assertEquals("text/html", page.contentType());
        assertTrue(page.body().contains("Hello Collections"));
    }
}
