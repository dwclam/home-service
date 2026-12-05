package com.homeservice.catalog.controller;

import com.homeservice.catalog.dto.response.CategoryTreeResponse;
import com.homeservice.catalog.service.CategoryService;
import com.homeservice.common.dto.StandardResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

// UC30: cây danh mục công khai. Bọc StandardResponse.
@RestController
@RequestMapping({"/api/public/categories", "/api/v1/public/categories"})
@RequiredArgsConstructor
public class CategoryPublicController {

    private final CategoryService categoryService;

    @GetMapping("/tree")
    public StandardResponse<List<CategoryTreeResponse>> tree() {
        return StandardResponse.success(categoryService.getPublicTree());
    }
}