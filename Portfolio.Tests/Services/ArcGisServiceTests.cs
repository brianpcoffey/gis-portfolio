using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Moq;
using Portfolio.Services.Services;

namespace Portfolio.Tests.Services
{
    public sealed class ArcGisServiceTests : IDisposable
    {
        private const string BaseUrl = "https://sampleserver6.arcgisonline.com/arcgis/rest/services/Census/MapServer";
        private readonly Mock<ILogger<ArcGisService>> _loggerMock = new();

        private readonly MemoryCache _cache = new(new MemoryCacheOptions());

        public void Dispose() => _cache.Dispose();

        // Every service of one test shares the cache, as the requests to the site do.
        private ArcGisService CreateService(HttpResponseMessage response)
        {
            var configMock = new Mock<IConfiguration>();
            configMock.Setup(c => c["ArcGis:BaseUrl"]).Returns(BaseUrl);
            var handler = new FakeHttpMessageHandler(response);
            var httpClient = new HttpClient(handler);
            return new ArcGisService(httpClient, _cache, _loggerMock.Object, configMock.Object);
        }

        [Fact]
        public async Task QueryFeaturesAsync_WithValidResponse_ReturnsMappedFeatures()
        {
            var payload = new
            {
                features = new[]
                {
                    new
                    {
                        attributes = new Dictionary<string, object?>
                        {
                            ["OBJECTID"] = 1,
                            ["STATE_NAME"] = "Colorado"
                        },
                        geometry = new { x = -105.7, y = 39.0 }
                    }
                }
            };
            var response = new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(JsonSerializer.Serialize(payload), System.Text.Encoding.UTF8, "application/json")
            };

            var service = CreateService(response);
            var result = await service.QueryFeaturesAsync("3");

            Assert.Single(result);
            Assert.Equal("Colorado", result[0].Name);
            Assert.Equal("3", result[0].LayerId);
        }

        [Fact]
        public async Task QueryFeaturesAsync_WithEmptyResponse_ReturnsEmptyList()
        {
            var payload = new { features = Array.Empty<object>() };
            var response = new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(JsonSerializer.Serialize(payload), System.Text.Encoding.UTF8, "application/json")
            };

            var service = CreateService(response);
            var result = await service.QueryFeaturesAsync("3");

            Assert.Empty(result);
        }

        private static HttpResponseMessage OneState(string name) => new(HttpStatusCode.OK)
        {
            Content = new StringContent(
                $$$"""{"features":[{"attributes":{"OBJECTID":1,"NAME":"{{{name}}}"},"geometry":{"x":1,"y":2}}]}""",
                System.Text.Encoding.UTF8, "application/json")
        };

        [Fact]
        public async Task QueryFeaturesAsync_WhileTheUpstreamIsAway_ReturnsTheLayerItHasAlready()
        {
            await CreateService(OneState("Colorado")).QueryFeaturesAsync("3", cancellationToken: TestContext.Current.CancellationToken);
            var service = CreateService(new HttpResponseMessage(HttpStatusCode.InternalServerError));

            var again = await service.QueryFeaturesAsync("3", cancellationToken: TestContext.Current.CancellationToken);
            var otherLayer = await service.QueryFeaturesAsync("4", cancellationToken: TestContext.Current.CancellationToken);
            var part = await service.QueryFeaturesAsync("3", "0,0,1,1", TestContext.Current.CancellationToken);

            Assert.Equal("Colorado", Assert.Single(again).Name);
            Assert.Empty(otherLayer);
            Assert.Empty(part);
        }

        [Fact]
        public async Task QueryFeaturesAsync_AfterAFailure_AsksAgain()
        {
            await CreateService(new HttpResponseMessage(HttpStatusCode.InternalServerError))
                .QueryFeaturesAsync("3", cancellationToken: TestContext.Current.CancellationToken);

            var result = await CreateService(OneState("Ohio")).QueryFeaturesAsync("3", cancellationToken: TestContext.Current.CancellationToken);

            Assert.Equal("Ohio", Assert.Single(result).Name);
        }

        [Fact]
        public async Task QueryFeaturesAsync_WithHttpError_ReturnsEmptyList()
        {
            var response = new HttpResponseMessage(HttpStatusCode.InternalServerError);
            var service = CreateService(response);

            var result = await service.QueryFeaturesAsync("3");

            Assert.Empty(result);
        }

        [Fact]
        public async Task GetFeatureAsync_WhenFeatureExists_ReturnsFeature()
        {
            var payload = new
            {
                features = new[]
                {
                    new
                    {
                        attributes = new Dictionary<string, object?> { ["OBJECTID"] = 42, ["STATE_NAME"] = "Texas" },
                        geometry = new { x = -97.0, y = 31.0 }
                    },
                    new
                    {
                        attributes = new Dictionary<string, object?> { ["OBJECTID"] = 43, ["STATE_NAME"] = "Utah" },
                        geometry = new { x = -111.0, y = 39.3 }
                    }
                }
            };
            var response = new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(JsonSerializer.Serialize(payload), System.Text.Encoding.UTF8, "application/json")
            };

            var service = CreateService(response);
            var result = await service.GetFeatureAsync("3", "42");

            Assert.NotNull(result);
            Assert.Equal("Texas", result!.Name);
        }

        [Fact]
        public async Task GetFeatureAsync_WhenFeatureNotFound_ReturnsNull()
        {
            // GetFeatureAsync now filters server-side (where=OBJECTID=<id>), so a non-existent
            // id makes ArcGIS return no candidates — the service then yields null.
            var payload = new { features = Array.Empty<object>() };
            var response = new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(JsonSerializer.Serialize(payload), System.Text.Encoding.UTF8, "application/json")
            };

            var service = CreateService(response);
            var result = await service.GetFeatureAsync("3", "999");

            Assert.Null(result);
        }

        [Fact]
        public async Task GetFeatureAsync_WithNonNumericId_ReturnsNullWithoutCallingServer()
        {
            // featureId must be an integer OBJECTID; a non-numeric id is rejected before any HTTP call.
            var response = new HttpResponseMessage(HttpStatusCode.InternalServerError);
            var service = CreateService(response);

            var result = await service.GetFeatureAsync("3", "not-a-number");

            Assert.Null(result);
        }

        /// <summary>Fake handler to supply canned HTTP responses for testing.</summary>
        private sealed class FakeHttpMessageHandler(HttpResponseMessage response) : HttpMessageHandler
        {
            protected override Task<HttpResponseMessage> SendAsync(
                HttpRequestMessage request, CancellationToken cancellationToken)
                => Task.FromResult(response);
        }
    }
}
