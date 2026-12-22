package com.homeservice.booking.dto.request;

import com.homeservice.booking.enums.BookingStatus;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class BookingAgendaRequest {
    public enum View { ALL, UPCOMING, ENDED, DUE }

    @NotNull
    private View view = View.ALL;
    private BookingStatus status;
    @Size(max = 200)
    private String keyword = "";
    @Min(0)
    private int page;
    @Min(1) @Max(100)
    private int size = 5;
}
