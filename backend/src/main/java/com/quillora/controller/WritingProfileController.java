package com.quillora.controller;

import com.quillora.dto.WritingProfileResponse;
import com.quillora.dto.WritingProfileUpdateRequest;
import com.quillora.service.WritingProfileService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/writing-profile")
public class WritingProfileController {

    private final WritingProfileService profileService;

    public WritingProfileController(WritingProfileService profileService) {
        this.profileService = profileService;
    }

    @GetMapping
    public WritingProfileResponse getProfile() {
        return profileService.getProfile();
    }

    @PutMapping
    public WritingProfileResponse updateProfile(@Valid @RequestBody WritingProfileUpdateRequest request) {
        return profileService.updateProfile(request);
    }
}
