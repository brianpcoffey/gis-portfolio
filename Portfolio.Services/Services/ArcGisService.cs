using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Portfolio.Common.DTOs;
using Portfolio.Repositories.Diagnostics;
using Portfolio.Services.Interfaces;

namespace Portfolio.Services.Services
{
    public class ArcGisService : IArcGisService
    {
        // The states on the map hardly ever change. Kept for a day, they are there at once, also while the upstream service is
        // slow or away. Only the last whole layer is kept, so that asking for many layers can't fill the memory.
        private const string LayerCacheKey = "arcgis-layer";
        private static readonly TimeSpan LayerCacheTime = TimeSpan.FromDays(1);

        private readonly HttpClient _httpClient;
        private readonly IMemoryCache _cache;
        private readonly ILogger<ArcGisService> _logger;
        private readonly string _baseUrl;

        public ArcGisService(HttpClient httpClient, IMemoryCache cache, ILogger<ArcGisService> logger, IConfiguration configuration)
        {
            _httpClient = httpClient;
            _cache = cache;
            _logger = logger;
            _baseUrl = configuration["ArcGis:BaseUrl"]
                ?? throw new InvalidOperationException("ArcGis:BaseUrl configuration is missing.");
        }

        public async Task<List<FeatureDto>> QueryFeaturesAsync(string layerId, string? bbox = null, CancellationToken cancellationToken = default)
        {
            ArgumentException.ThrowIfNullOrWhiteSpace(layerId, nameof(layerId));

            var wholeLayer = string.IsNullOrEmpty(bbox);
            if (wholeLayer && _cache.TryGetValue(LayerCacheKey, out CachedLayer? cached) && cached?.LayerId == layerId)
                return cached.Features;

            var features = await QueryFeaturesCoreAsync(layerId, "1=1", bbox, cancellationToken);
            if (wholeLayer && features.Count > 0)
                _cache.Set(LayerCacheKey, new CachedLayer(layerId, features), LayerCacheTime);

            return features;
        }

        // Core query shared by the public list query and the single-feature lookup.
        private async Task<List<FeatureDto>> QueryFeaturesCoreAsync(string layerId, string whereClause, string? bbox, CancellationToken cancellationToken)
        {
            // Encode the caller-supplied layerId to prevent URL injection. whereClause is NOT
            // encoded: it is always code-supplied ("1=1" or "OBJECTID=<validated int>"), never user
            // input, and ArcGIS expects the raw `where=1=1` form (percent-encoding the '=' can break
            // servers that don't decode it inside the where value).
            var encodedLayerId = Uri.EscapeDataString(layerId);
            var url = $"{_baseUrl}/{encodedLayerId}/query?where={whereClause}&f=json&outFields=*";
            if (!string.IsNullOrEmpty(bbox))
            {
                // bbox is caller-supplied; encode it to prevent URL injection.
                var encodedBbox = Uri.EscapeDataString(bbox);
                url += $"&geometry={encodedBbox}&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects";
            }

            try
            {
                _logger.LogInformation("Querying ArcGIS features: {Url}", LogRedaction.SingleLine(url));
                var response = await _httpClient.GetAsync(url, cancellationToken);
                response.EnsureSuccessStatusCode();

                var arcGisResponse = await response.Content.ReadFromJsonAsync<ArcGisQueryResponse>(cancellationToken: cancellationToken);
                if (arcGisResponse?.Features is null or { Count: 0 })
                    return [];

                return [.. arcGisResponse.Features.Select(f => new FeatureDto
                {
                    LayerId = layerId,
                    FeatureId = f.Attributes.TryGetValue("OBJECTID", out var id) ? id?.ToString() ?? "" : "",
                    Name = GetFeatureName(f.Attributes),
                    GeometryJson = JsonSerializer.Serialize(f.Geometry),
                    Attributes = f.Attributes
                })];
            }
            catch (OperationCanceledException)
            {
                _logger.LogWarning("ArcGIS feature query was canceled.");
                throw;
            }
            catch (HttpRequestException ex)
            {
                _logger.LogError(ex, "HTTP error querying ArcGIS features");
                return [];
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error querying ArcGIS features");
                return [];
            }
        }

        public async Task<FeatureDto?> GetFeatureAsync(string layerId, string featureId, CancellationToken cancellationToken = default)
        {
            ArgumentException.ThrowIfNullOrWhiteSpace(layerId, nameof(layerId));

            // featureId is the ArcGIS OBJECTID (an integer). Validate it so it can be placed in the
            // where clause safely, and query just that one feature rather than the entire layer.
            if (!long.TryParse(featureId, out var objectId))
                return null;

            var features = await QueryFeaturesCoreAsync(layerId, $"OBJECTID={objectId}", null, cancellationToken);
            return features.FirstOrDefault();
        }

        private static string GetFeatureName(Dictionary<string, object?> attributes)
        {
            if (attributes.TryGetValue("STATE_NAME", out var stateName) && stateName is not null)
                return stateName.ToString() ?? "";

            if (attributes.TryGetValue("NAME", out var name) && name is not null)
                return name.ToString() ?? "";

            if (attributes.TryGetValue("OBJECTID", out var objectId) && objectId is not null)
                return $"Feature {objectId}";

            return "Unknown Feature";
        }

        private sealed record CachedLayer(string LayerId, List<FeatureDto> Features);

        private sealed class ArcGisQueryResponse
        {
            public List<ArcGisFeature> Features { get; set; } = [];
        }

        private sealed class ArcGisFeature
        {
            public Dictionary<string, object?> Attributes { get; set; } = [];
            public object? Geometry { get; set; }
        }
    }
}
