package com.quillora.controller;

import com.quillora.dto.ThoughtCategoryResponse;
import com.quillora.dto.ThoughtCreateRequest;
import com.quillora.dto.ThoughtResponse;
import com.quillora.dto.ThoughtUpdateRequest;
import com.quillora.service.ThoughtService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/thoughts")
public class ThoughtController {

    private final ThoughtService thoughtService;

    public ThoughtController(ThoughtService thoughtService) {
        this.thoughtService = thoughtService;
    }

    @GetMapping
    public List<ThoughtResponse> listThoughts(@RequestParam(required = false) String category) {
        return thoughtService.list(category);
    }

    @GetMapping("/categories")
    public List<ThoughtCategoryResponse> listCategories() {
        return thoughtService.listCategories();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ThoughtResponse createThought(@Valid @RequestBody ThoughtCreateRequest request) {
        return thoughtService.create(request);
    }

    @PutMapping("/{id}")
    public ThoughtResponse updateThought(
            @PathVariable String id,
            @Valid @RequestBody ThoughtUpdateRequest request
    ) {
        return thoughtService.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteThought(@PathVariable String id) {
        thoughtService.delete(id);
    }
}
