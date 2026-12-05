package com.homeservice.catalog.controller;

import com.homeservice.catalog.dto.request.CreateCategoryRequest;
import com.homeservice.catalog.dto.request.UpdateCategoryRequest;
import com.homeservice.catalog.dto.response.CategoryResponse;
import com.homeservice.catalog.service.CategoryService;
import com.homeservice.common.dto.StandardResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;

// UC30: admin quản lý danh mục. Bọc StandardResponse.
@RestController
@RequestMapping({"/api/admin/categories", "/api/v1/admin/categories"})
@RequiredArgsConstructor
public class CategoryAdminController {

    private final CategoryService categoryService;

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public StandardResponse<CategoryResponse> create(@Valid @RequestBody CreateCategoryRequest req) {
        return StandardResponse.success("Đã tạo danh mục", categoryService.create(req));
    }

    @GetMapping("/{id}")
    public StandardResponse<CategoryResponse> getById(@PathVariable Long id) {
        return StandardResponse.success(categoryService.getById(id));
    }

    @GetMapping
    public StandardResponse<List<CategoryResponse>> getAll() {
        return StandardResponse.success(categoryService.getAll());
    }

    @PutMapping("/{id}")
    public StandardResponse<CategoryResponse> update(@PathVariable Long id,
                                                     @Valid @RequestBody UpdateCategoryRequest req) {
        return StandardResponse.success("Đã cập nhật danh mục", categoryService.update(id, req));
    }

    @PatchMapping("/{id}/active")
    public StandardResponse<CategoryResponse> setActive(@PathVariable Long id, @RequestParam boolean value) {
        return StandardResponse.success(value ? "Đã bật danh mục" : "Đã tắt danh mục",
                categoryService.setActive(id, value));
    }
}