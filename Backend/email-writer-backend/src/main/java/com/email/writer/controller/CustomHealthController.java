package com.email.writer.controller;

import org.springframework.boot.health.actuate.endpoint.CompositeHealthDescriptor;
import org.springframework.boot.health.actuate.endpoint.HealthDescriptor;
import org.springframework.boot.health.actuate.endpoint.HealthEndpoint;
import org.springframework.boot.health.contributor.Status;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Custom health endpoint that aggregates actuator health details into a
 * clean JSON response suitable for monitoring dashboards and cron job pings.
 *
 * This controller was previously only in the inner (undeployed) copy of the
 * backend. Brought to the outer (deployed) copy so that:
 *   1. /custom-health actually exists in production
 *   2. Cron job keepalive pings work correctly
 *   3. The response format is human-readable (status + per-service breakdown)
 *
 * Endpoint: GET /custom-health (public — whitelisted in SecurityConfig)
 *
 * Response (healthy):
 *   { "status": "UP", "services": { "database": "UP" } }
 *
 * Response (degraded):
 *   { "status": "DOWN", "services": { "database": "DOWN" } }
 *   HTTP 503 Service Unavailable
 *
 * For cron job pings: use /actuator/health (simpler) or /custom-health (richer).
 */
@RestController
public class CustomHealthController {

    private final HealthEndpoint healthEndpoint;

    public CustomHealthController(HealthEndpoint healthEndpoint) {
        this.healthEndpoint = healthEndpoint;
    }

    @GetMapping("/custom-health")
    public ResponseEntity<Map<String, Object>> health() {
        HealthDescriptor health = healthEndpoint.health();

        Map<String, String> services = new LinkedHashMap<>();
        if (health instanceof CompositeHealthDescriptor composite && composite.getComponents() != null) {
            composite.getComponents().forEach((name, component) -> services.put(
                    // Map actuator internal names to readable keys
                    name.equalsIgnoreCase("db") ? "database" : name,
                    component.getStatus().getCode()));
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("status", health.getStatus().getCode());
        response.put("services", services);

        HttpStatus httpStatus = Status.UP.equals(health.getStatus()) ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE;
        return ResponseEntity.status(httpStatus).body(response);
    }
}
