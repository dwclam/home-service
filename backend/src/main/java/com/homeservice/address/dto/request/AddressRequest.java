package com.homeservice.address.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

// Body của POST (tạo) và PUT (sửa) địa chỉ.
@Getter
@Setter
@NoArgsConstructor
public class AddressRequest {
    @NotBlank(message = "Tên gợi nhớ là bắt buộc")
    @Size(max = 100, message = "Tên gợi nhớ tối đa 100 ký tự")
    private String label;

    @NotBlank(message = "Tên người nhận là bắt buộc")
    @Size(max = 150, message = "Tên người nhận tối đa 150 ký tự")
    private String recipientName;

    @NotBlank(message = "Số điện thoại người nhận là bắt buộc")
    @Size(max = 32, message = "Số điện thoại tối đa 32 ký tự")
    private String recipientPhone;

    @NotBlank(message = "Địa chỉ chi tiết là bắt buộc")
    private String addressLine;

    @Size(max = 150, message = "Phường/xã tối đa 150 ký tự")
    private String ward;

    @NotBlank(message = "Tỉnh/thành phố là bắt buộc")
    @Size(max = 150, message = "Tỉnh/thành phố tối đa 150 ký tự")
    private String city;

    private String instructions;

    // Chỉ dùng khi tạo mới; khi sửa thì bỏ qua (đặt mặc định có API riêng)
    private Boolean isDefault;
}
