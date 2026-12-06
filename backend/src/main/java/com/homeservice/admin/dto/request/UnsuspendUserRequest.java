package com.homeservice.admin.dto.request;

import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

// Body của POST /api/admin/users/{id}/unsuspend. Lý do không bắt buộc.
@Getter
@Setter
@NoArgsConstructor
public class UnsuspendUserRequest {
    @Size(max = 500, message = "Lý do tối đa 500 ký tự")
    private String reason;
}
