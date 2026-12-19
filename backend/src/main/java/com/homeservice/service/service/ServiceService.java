package com.homeservice.service.service;

import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.catalog.entity.Category;
import com.homeservice.catalog.entity.ServiceImage;
import com.homeservice.catalog.repository.CategoryRepository;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.common.exception.DataConflictException;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.favorite.repository.CustomerFavoriteServiceRepository;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.repository.ProviderProfileRepository;
import com.homeservice.service.dto.CreateServiceRequest;
import com.homeservice.service.dto.ServiceResponse;
import com.homeservice.service.dto.UpdateServiceRequest;
import com.homeservice.catalog.entity.ServiceOffering;
import com.homeservice.catalog.enums.ServiceStatus;
import com.homeservice.service.mapper.ServiceMapper;
import com.homeservice.service.repository.ServiceImageRepository;
import com.homeservice.service.repository.ServiceRepository;
import com.homeservice.provider.service.ProviderAccountGuard;
import com.homeservice.common.dto.PageResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

// Dùng tên đầy đủ vì entity của ta cũng tên là Service
@org.springframework.stereotype.Service
@RequiredArgsConstructor
public class ServiceService {

    private final ServiceRepository serviceRepository;
    private final ServiceImageRepository serviceImageRepository;
    private final CategoryRepository categoryRepository;
    private final ProviderProfileRepository providerProfileRepository;
    private final BookingRepository bookingRepository;
    private final CustomerFavoriteServiceRepository customerFavoriteServiceRepository;
    private final ServiceMapper serviceMapper;
    private final ProviderAccountGuard providerAccountGuard;

    // Tạo dịch vụ mới (luôn là DRAFT)
    @Transactional
    public ServiceResponse create(Long providerId, CreateServiceRequest req) {
        providerAccountGuard.requireActive(providerId);
        ProviderProfile provider = providerProfileRepository.findById(providerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy hồ sơ nhà cung cấp"));
        Category category = getActiveCategory(req.getCategoryId());

        ServiceOffering saved = serviceRepository.save(serviceMapper.toEntity(req, provider, category));
        return serviceMapper.toResponse(saved);
    }

    // Sửa dịch vụ của chính NCC
    @Transactional
    public ServiceResponse update(Long providerId, Long id, UpdateServiceRequest req) {
        providerAccountGuard.requireActive(providerId);
        ServiceOffering s = getOwned(providerId, id);

        // Chỉ bắt buộc danh mục đang bật khi NCC đổi sang danh mục khác
        Category category = s.getCategory();
        if (!category.getId().equals(req.getCategoryId())) {
            category = getActiveCategory(req.getCategoryId());
        }
        serviceMapper.applyUpdate(s, req, category);
        ServiceOffering saved = serviceRepository.save(s);
        List<ServiceImage> images = serviceImageRepository.findByServiceIdOrderBySortOrderAsc(saved.getId());
        return serviceMapper.toResponse(saved, images);
    }

    // Xem chi tiết 1 dịch vụ của mình
    @Transactional(readOnly = true)
    public ServiceResponse getMine(Long providerId, Long id) {
        providerAccountGuard.requireActive(providerId);
        ServiceOffering owned = getOwned(providerId, id);
        List<ServiceImage> images = serviceImageRepository.findByServiceIdOrderBySortOrderAsc(owned.getId());
        return serviceMapper.toResponse(owned, images);
    }

    // Danh sách dịch vụ của mình, lọc theo trạng thái nếu có
    @Transactional(readOnly = true)
    public PageResponse<ServiceResponse> listMine(Long providerId, ServiceStatus status, Pageable pageable) {
        // providerAccountGuard.requireActive(providerId);  // bỏ dấu // nếu đã làm 7.2
        Page<ServiceOffering> page = (status == null)
                ? serviceRepository.findByProviderAccountId(providerId, pageable)
                : serviceRepository.findByProviderAccountIdAndStatus(providerId, status, pageable);

        if (page.isEmpty()) {
            return new PageResponse<>(List.of(), page.getNumber(), page.getSize(),
                    page.getTotalElements(), page.getTotalPages());
        }

        List<Long> serviceIds = page.getContent().stream().map(ServiceOffering::getId).toList();
        Map<Long, List<ServiceImage>> imagesByServiceId = new HashMap<>();
        for (ServiceImage img : serviceImageRepository
                .findByServiceIdInOrderByServiceIdAscSortOrderAscIdAsc(serviceIds)) {
            imagesByServiceId
                    .computeIfAbsent(img.getService().getId(), k -> new ArrayList<>())
                    .add(img);
        }

        List<ServiceResponse> items = page.getContent().stream()
                .map(s -> serviceMapper.toResponse(s, imagesByServiceId.getOrDefault(s.getId(), List.of())))
                .toList();
        return new PageResponse<>(items, page.getNumber(), page.getSize(),
                page.getTotalElements(), page.getTotalPages());
    }

    // Đổi trạng thái: công khai hoặc lưu trữ (không cho quay về DRAFT)
    @Transactional
    public ServiceResponse changeStatus(Long providerId, Long id, ServiceStatus target) {
        providerAccountGuard.requireActive(providerId);
        ServiceOffering s = getOwned(providerId, id);

        if (target == ServiceStatus.DRAFT) {
            throw new BusinessException("Không thể chuyển dịch vụ về trạng thái nháp");
        }
        if (s.getStatus() == target) {
            throw new BusinessException("Dịch vụ đã ở trạng thái này");
        }
        // Công khai thì danh mục phải còn bật
        if (target == ServiceStatus.PUBLISHED && !isCategoryUsable(s.getCategory())) {
            throw new BusinessException("Danh mục (hoặc danh mục cha) đang bị tắt, không thể công khai dịch vụ");
        }
        s.setStatus(target);
        ServiceOffering saved = serviceRepository.save(s);
        List<ServiceImage> images = serviceImageRepository.findByServiceIdOrderBySortOrderAsc(saved.getId());
        return serviceMapper.toResponse(saved, images);
    }

    // Xóa vĩnh viễn gói dịch vụ của chính NCC (chỉ khi chưa phát sinh đơn đặt lịch)
    @Transactional
    public void delete(Long providerId, Long id) {
        providerAccountGuard.requireActive(providerId);
        ServiceOffering s = getOwned(providerId, id);

        if (bookingRepository.existsByServiceId(s.getId())) {
            throw new DataConflictException(
                    "Gói dịch vụ này đã phát sinh đơn đặt lịch nên không thể xóa vĩnh viễn để bảo toàn lịch sử đơn hàng. Vui lòng chọn 'Lưu trữ' để ngừng hiển thị với khách hàng."
            );
        }

        customerFavoriteServiceRepository.deleteByServiceId(s.getId());
        serviceImageRepository.deleteByServiceId(s.getId());
        serviceRepository.delete(s);
    }

    // Lấy dịch vụ chỉ khi đúng là của NCC này, không thì coi như không tồn tại
    private ServiceOffering getOwned(Long providerId, Long id) {
        return serviceRepository.findByIdAndProviderAccountId(id, providerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy dịch vụ"));
    }

    // Lấy danh mục và bắt buộc đang bật
    private Category getActiveCategory(Long categoryId) {
        Category c = categoryRepository.findById(categoryId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy danh mục"));
        if (!isCategoryUsable(c)) {
            throw new BusinessException("Danh mục (hoặc danh mục cha) đang bị tắt");
        }
        return c;
    }

    // Danh mục dùng được khi chính nó và mọi danh mục cha phía trên đều đang bật
    private boolean isCategoryUsable(Category category) {
        for (Category c = category; c != null; c = c.getParent()) {
            if (!Boolean.TRUE.equals(c.getIsActive())) {
                return false;
            }
        }
        return true;
    }
}
