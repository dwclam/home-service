package com.homeservice.audit.repository;

import com.homeservice.audit.entity.AdminAuditLog;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface AdminAuditLogRepository extends JpaRepository<AdminAuditLog, Long> {

    @Query("SELECT a.changes FROM AdminAuditLog a WHERE a.entityType = :type AND a.entityId = :id " +
           "AND a.action = :action AND a.changes IS NOT NULL")
    List<String> findChanges(@Param("type") String type, @Param("id") String id, @Param("action") String action);

    @EntityGraph(attributePaths = {"admin"})
    List<AdminAuditLog> findByEntityTypeAndEntityIdOrderByCreatedAtDesc(String entityType, String entityId);
}
