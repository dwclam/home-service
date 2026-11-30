package com.homeservice.customer.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;

// Body của PUT /api/customer/profile. Chỉ có tên và điện thoại; email, loại tài khoản không sửa được.
@Getter
@NoArgsConstructor
public class UpdateCustomerProfileRequest {
    @NotBlank(message = "Tên hiển thị là bắt buộc")
    @Size(max = 150, message = "Tên hiển thị tối đa 150 ký tự")
    private String displayName;

    @Size(max = 32, message = "Số điện thoại tối đa 32 ký tự")
    private String phone;

    // Cắt khoảng trắng đầu cuối, giống RegisterCustomerRequest
    public void setDisplayName(String displayName) {
        this.displayName = displayName == null ? null : displayName.strip();
    }

    // Rỗng hoặc chỉ khoảng trắng thì thành null (nghĩa là xóa số điện thoại)
    public void setPhone(String phone) {
        this.phone = phone == null || phone.isBlank() ? null : phone.strip();
    }
}
