
export function calculateErrorRate(totalRequests, failedRequests) {
  if (totalRequests <= 0) {
    return 0;
  }

  return (failedRequests / totalRequests) * 100;
}

export function calculateAverageLatency(latencies) {
  if (latencies.length === 0) {
    return 0;
  }

  const totalLatency = latencies.reduce(
    (sum, latency) => sum + latency,
    0
  );

  return totalLatency / latencies.length;
}

export function evaluateAlerts(metrics, thresholds) {
  const alerts = [];

  if (metrics.averageLatency > thresholds.maxLatency) {
    alerts.push("HIGH_LATENCY");
  }

  if (metrics.errorRate > thresholds.maxErrorRate) {
    alerts.push("HIGH_ERROR_RATE");
  }

  return alerts;
}
