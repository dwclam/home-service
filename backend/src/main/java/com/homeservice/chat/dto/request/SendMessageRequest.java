package com.homeservice.chat.dto.request;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Request gửi tin nhắn văn bản hoặc đính kèm hình ảnh trong cuộc trò chuyện (dùng chung cho Chat Hỗ trợ UC33/UC39 và Chat NCC UC13/UC24).
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SendMessageRequest {

    @Size(max = 2000, message = "Nội dung tin nhắn tối đa 2000 ký tự")
    private String body;

    @Size(max = 500, message = "Đường dẫn ảnh đính kèm tối đa 500 ký tự")
    private String attachmentUrl;

    private Long bookingId;

    @AssertTrue(message = "Nội dung tin nhắn không được để trống")
    public boolean isHasBodyOrAttachment() {
        boolean hasBody = body != null && !body.trim().isEmpty();
        boolean hasAttachment = attachmentUrl != null && !attachmentUrl.trim().isEmpty();
        return hasBody || hasAttachment;
    }
}
