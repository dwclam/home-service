package com.homeservice.admin.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

// Body của POST /api/admin/users/{id}/suspend. Lý do bắt buộc.
@Getter
@Setter
@NoArgsConstructor
public class SuspendUserRequest {
    @NotBlank(message = "Lý do khóa là bắt buộc")
    @Size(max = 500, message = "Lý do tối đa 500 ký tự")
    private String reason;
}
