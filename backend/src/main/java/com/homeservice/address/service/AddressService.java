package com.homeservice.address.service;

import com.homeservice.account.entity.Account;
import com.homeservice.account.entity.CustomerAddress;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.address.dto.request.AddressRequest;
import com.homeservice.address.dto.response.AddressResponse;
import com.homeservice.address.repository.AddressRepository;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.util.List;

// UC37: sổ địa chỉ của khách. Mọi thao tác chỉ trên địa chỉ của chính khách.
@Service
@RequiredArgsConstructor
public class AddressService {
    private final AddressRepository addresses;
    private final AccountRepository accounts;
    private final Clock clock;

    @Transactional(readOnly = true)
    public List<AddressResponse> list(Long customerId) {
        return addresses.findActiveByCustomer(customerId).stream()
                .map(AddressResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public AddressResponse get(Long customerId, Long id) {
        return AddressResponse.from(findOwnedActive(customerId, id));
    }

    // Tạo: địa chỉ đầu tiên tự thành mặc định; isDefault=true thì chuyển mặc định sang địa chỉ này
    @Transactional
    public AddressResponse create(Long customerId, AddressRequest request) {
        Account customer = lockCustomer(customerId);
        boolean makeDefault = Boolean.TRUE.equals(request.getIsDefault())
                || addresses.countByCustomerIdAndArchivedAtIsNull(customerId) == 0;
        if (makeDefault) {
            clearDefaults(customerId, null);
        }
        CustomerAddress address = new CustomerAddress();
        address.setCustomer(customer);
        applyFields(address, request);
        address.setIsDefault(makeDefault);
        return AddressResponse.from(addresses.save(address));
    }

    // Sửa nội dung; không đổi mặc định. Địa chỉ đã lưu trữ thì 404.
    @Transactional
    public AddressResponse update(Long customerId, Long id, AddressRequest request) {
        lockCustomer(customerId);
        CustomerAddress address = findOwnedActive(customerId, id);
        applyFields(address, request);
        return AddressResponse.from(address);
    }

    // Đặt mặc định: bỏ mặc định của các địa chỉ khác
    @Transactional
    public AddressResponse setDefault(Long customerId, Long id) {
        lockCustomer(customerId);
        CustomerAddress address = findOwnedActive(customerId, id);
        clearDefaults(customerId, address.getId());
        address.setIsDefault(true);
        return AddressResponse.from(address);
    }

    // Lưu trữ thay xóa cứng; địa chỉ lưu trữ bị bỏ mặc định. Đơn cũ không bị ảnh hưởng.
    @Transactional
    public void archive(Long customerId, Long id) {
        lockCustomer(customerId);
        CustomerAddress address = findOwnedActive(customerId, id);
        address.setIsDefault(false);
        address.setArchivedAt(clock.instant());
    }

    // Khóa dòng account của khách để các thao tác ghi cùng khách nối tiếp nhau
    // Khóa dòng account của khách để các thao tác ghi cùng khách nối tiếp nhau;
    // chặn khách bị khóa (access JWT cũ vẫn dùng được đến khi hết hạn)
    private Account lockCustomer(Long customerId) {
        Account customer = accounts.findByIdForUpdate(customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản."));
        if (customer.getStatus() != AccountStatus.ACTIVE) {
            throw new BusinessException("Tài khoản không ở trạng thái hoạt động nên không thể thay đổi sổ địa chỉ.");
        }
        return customer;
    }

    // Tìm đúng chủ và chưa lưu trữ; người khác hoặc không tồn tại đều 404
    private CustomerAddress findOwnedActive(Long customerId, Long id) {
        return addresses.findByIdAndCustomerId(id, customerId)
                .filter(a -> a.getArchivedAt() == null)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy địa chỉ."));
    }

    // Bỏ mặc định của mọi địa chỉ còn hiệu lực, trừ keepId (nếu có)
    private void clearDefaults(Long customerId, Long keepId) {
        List<CustomerAddress> defaults = addresses.findActiveDefaults(customerId);
        for (CustomerAddress d : defaults) {
            if (keepId == null || !d.getId().equals(keepId)) {
                d.setIsDefault(false);
            }
        }
        // Ghi xuống DB ngay để thứ tự cập nhật đúng (bỏ cũ trước, đặt mới sau)
        addresses.flush();
    }

    private void applyFields(CustomerAddress a, AddressRequest r) {
        a.setLabel(r.getLabel().trim());
        a.setRecipientName(r.getRecipientName().trim());
        a.setRecipientPhone(r.getRecipientPhone().trim());
        a.setAddressLine(r.getAddressLine().trim());
        a.setWard(trimToNull(r.getWard()));
        a.setCity(r.getCity().trim());
        a.setInstructions(trimToNull(r.getInstructions()));
    }

    private String trimToNull(String s) {
        return (s == null || s.isBlank()) ? null : s.trim();
    }
}