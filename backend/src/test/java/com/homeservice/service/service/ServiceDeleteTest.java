package com.homeservice.service.service;

import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.catalog.entity.ServiceOffering;
import com.homeservice.catalog.repository.CategoryRepository;
import com.homeservice.common.exception.DataConflictException;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.favorite.repository.CustomerFavoriteServiceRepository;
import com.homeservice.provider.repository.ProviderProfileRepository;
import com.homeservice.provider.service.ProviderAccountGuard;
import com.homeservice.service.mapper.ServiceMapper;
import com.homeservice.service.repository.ServiceImageRepository;
import com.homeservice.service.repository.ServiceRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ServiceDeleteTest {

    @Mock
    private ServiceRepository serviceRepository;
    @Mock
    private ServiceImageRepository serviceImageRepository;
    @Mock
    private CategoryRepository categoryRepository;
    @Mock
    private ProviderProfileRepository providerProfileRepository;
    @Mock
    private BookingRepository bookingRepository;
    @Mock
    private CustomerFavoriteServiceRepository customerFavoriteServiceRepository;
    @Mock
    private ServiceMapper serviceMapper;
    @Mock
    private ProviderAccountGuard providerAccountGuard;

    @InjectMocks
    private ServiceService serviceService;

    @Test
    void delete_unusedOwnedService_deletesFavoritesImagesAndService() {
        Long providerId = 10L;
        Long serviceId = 99L;
        ServiceOffering offering = new ServiceOffering();
        offering.setId(serviceId);

        when(serviceRepository.findByIdAndProviderAccountId(serviceId, providerId))
                .thenReturn(Optional.of(offering));
        when(bookingRepository.existsByServiceId(serviceId)).thenReturn(false);

        serviceService.delete(providerId, serviceId);

        InOrder inOrder = inOrder(
                providerAccountGuard,
                customerFavoriteServiceRepository,
                serviceImageRepository,
                serviceRepository
        );
        inOrder.verify(providerAccountGuard).requireActive(providerId);
        inOrder.verify(customerFavoriteServiceRepository).deleteByServiceId(serviceId);
        inOrder.verify(serviceImageRepository).deleteByServiceId(serviceId);
        inOrder.verify(serviceRepository).delete(offering);
    }

    @Test
    void delete_serviceWithExistingBookings_throwsDataConflictException() {
        Long providerId = 10L;
        Long serviceId = 99L;
        ServiceOffering offering = new ServiceOffering();
        offering.setId(serviceId);

        when(serviceRepository.findByIdAndProviderAccountId(serviceId, providerId))
                .thenReturn(Optional.of(offering));
        when(bookingRepository.existsByServiceId(serviceId)).thenReturn(true);

        assertThatThrownBy(() -> serviceService.delete(providerId, serviceId))
                .isInstanceOf(DataConflictException.class)
                .hasMessageContaining("Lưu trữ");

        verify(customerFavoriteServiceRepository, never()).deleteByServiceId(any());
        verify(serviceImageRepository, never()).deleteByServiceId(any());
        verify(serviceRepository, never()).delete(any(ServiceOffering.class));
    }

    @Test
    void delete_notOwnedService_throwsResourceNotFoundException() {
        Long providerId = 10L;
        Long serviceId = 99L;

        when(serviceRepository.findByIdAndProviderAccountId(serviceId, providerId))
                .thenReturn(Optional.empty());

        assertThatThrownBy(() -> serviceService.delete(providerId, serviceId))
                .isInstanceOf(ResourceNotFoundException.class);

        verifyNoInteractions(bookingRepository, customerFavoriteServiceRepository, serviceImageRepository);
    }
}
