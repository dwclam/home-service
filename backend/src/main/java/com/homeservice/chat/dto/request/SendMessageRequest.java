package com.homeservice.chat.dto.request;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Request gửi tin nhắn văn bản hoặc đính kèm hình ảnh trong cuộc trò chuyện (dùng chung cho Chat Hỗ trợ UC33/UC39 và Chat NCC UC13/UC24).
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@SendMessageRequest.BodyOrAttachmentRequired
public class SendMessageRequest {

    @Size(max = 2000, message = "Nội dung tin nhắn tối đa 2000 ký tự")
    private String body;

    @Size(max = 500, message = "Đường dẫn ảnh đính kèm tối đa 500 ký tự")
    private String attachmentUrl;

    private Long bookingId;

    @Target(ElementType.TYPE)
    @Retention(RetentionPolicy.RUNTIME)
    @Constraint(validatedBy = BodyOrAttachmentValidator.class)
    public @interface BodyOrAttachmentRequired {
        String message() default "Nội dung tin nhắn không được để trống";

        Class<?>[] groups() default {};

        Class<? extends Payload>[] payload() default {};
    }

    public static class BodyOrAttachmentValidator
            implements ConstraintValidator<BodyOrAttachmentRequired, SendMessageRequest> {

        @Override
        public boolean isValid(SendMessageRequest value, ConstraintValidatorContext context) {
            if (value == null) {
                return true;
            }
            boolean hasBody = value.getBody() != null && !value.getBody().trim().isEmpty();
            boolean hasAttachment = value.getAttachmentUrl() != null && !value.getAttachmentUrl().trim().isEmpty();
            if (hasBody || hasAttachment) {
                return true;
            }
            context.disableDefaultConstraintViolation();
            context.buildConstraintViolationWithTemplate(context.getDefaultConstraintMessageTemplate())
                    .addPropertyNode("body")
                    .addConstraintViolation();
            return false;
        }
    }
}
