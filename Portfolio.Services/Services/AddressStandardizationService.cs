using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Logging;
using Portfolio.Common.ArcGis;
using Portfolio.Common.DTOs;
using Portfolio.Common.Enums;
using Portfolio.Services.Interfaces;

namespace Portfolio.Services.Services
{
    public class AddressStandardizationService : IAddressStandardizationService
    {
        private readonly HttpClient _httpClient;
        private readonly ILogger<AddressStandardizationService> _logger;

        private const string GeocodeUrl =
            "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates";

        // Street-suffix lookup (abbreviation OR full word) → canonical full word.
        // Covers the common USPS Publication 28 C1 suffixes so the parser reliably finds
        // the street/city boundary; full words map to themselves.
        private static readonly Dictionary<string, string> SuffixMap = new(StringComparer.OrdinalIgnoreCase)
        {
            ["St"] = "Street",
            ["Street"] = "Street",
            ["Ave"] = "Avenue",
            ["Av"] = "Avenue",
            ["Avenue"] = "Avenue",
            ["Blvd"] = "Boulevard",
            ["Blvd."] = "Boulevard",
            ["Boulevard"] = "Boulevard",
            ["Dr"] = "Drive",
            ["Drive"] = "Drive",
            ["Rd"] = "Road",
            ["Road"] = "Road",
            ["Ln"] = "Lane",
            ["Lane"] = "Lane",
            ["Ct"] = "Court",
            ["Court"] = "Court",
            ["Pl"] = "Place",
            ["Place"] = "Place",
            ["Hwy"] = "Highway",
            ["Highway"] = "Highway",
            ["Way"] = "Way",
            ["Cir"] = "Circle",
            ["Circle"] = "Circle",
            ["Pkwy"] = "Parkway",
            ["Parkway"] = "Parkway",
            ["Ter"] = "Terrace",
            ["Terr"] = "Terrace",
            ["Terrace"] = "Terrace",
            ["Trl"] = "Trail",
            ["Trail"] = "Trail",
            ["Loop"] = "Loop",
            ["Sq"] = "Square",
            ["Square"] = "Square",
            ["Pike"] = "Pike",
            ["Row"] = "Row",
            ["Run"] = "Run",
            ["Pass"] = "Pass",
            ["Path"] = "Path",
            ["Plz"] = "Plaza",
            ["Plaza"] = "Plaza",
            ["Cres"] = "Crescent",
            ["Crescent"] = "Crescent",
            ["Aly"] = "Alley",
            ["Alley"] = "Alley",
            ["Xing"] = "Crossing",
            ["Crossing"] = "Crossing",
            ["Ctr"] = "Center",
            ["Center"] = "Center",
            ["Cv"] = "Cove",
            ["Cove"] = "Cove",
            ["Mnr"] = "Manor",
            ["Manor"] = "Manor",
            ["Pt"] = "Point",
            ["Point"] = "Point",
            ["Rdg"] = "Ridge",
            ["Ridge"] = "Ridge",
            ["Vly"] = "Valley",
            ["Valley"] = "Valley",
            ["Vw"] = "View",
            ["View"] = "View",
            ["Grv"] = "Grove",
            ["Grove"] = "Grove",
            ["Gdns"] = "Gardens",
            ["Gardens"] = "Gardens",
            ["Blf"] = "Bluff",
            ["Bluff"] = "Bluff"
        };

        private static readonly HashSet<string> UsStateAbbreviations = new(StringComparer.OrdinalIgnoreCase)
        {
            "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA",
            "HI","ID","IL","IN","IA","KS","KY","LA","ME","MD",
            "MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ",
            "NM","NY","NC","ND","OH","OK","OR","PA","RI","SC",
            "SD","TN","TX","UT","VT","VA","WA","WV","WI","WY",
            "DC","PR","VI","GU","MP","AS"
        };

        // Names spelled out. West Virginia stands before Virginia, because the first match counts.
        private static readonly (string Name, string Abbreviation)[] StateNames =
        [
            ("Alabama", "AL"), ("Alaska", "AK"), ("Arizona", "AZ"), ("Arkansas", "AR"), ("California", "CA"),
            ("Colorado", "CO"), ("Connecticut", "CT"), ("Delaware", "DE"), ("Florida", "FL"), ("Georgia", "GA"),
            ("Hawaii", "HI"), ("Idaho", "ID"), ("Illinois", "IL"), ("Indiana", "IN"), ("Iowa", "IA"),
            ("Kansas", "KS"), ("Kentucky", "KY"), ("Louisiana", "LA"), ("Maine", "ME"), ("Maryland", "MD"),
            ("Massachusetts", "MA"), ("Michigan", "MI"), ("Minnesota", "MN"), ("Mississippi", "MS"),
            ("Missouri", "MO"), ("Montana", "MT"), ("Nebraska", "NE"), ("Nevada", "NV"), ("New Hampshire", "NH"),
            ("New Jersey", "NJ"), ("New Mexico", "NM"), ("New York", "NY"), ("North Carolina", "NC"),
            ("North Dakota", "ND"), ("Ohio", "OH"), ("Oklahoma", "OK"), ("Oregon", "OR"), ("Pennsylvania", "PA"),
            ("Rhode Island", "RI"), ("South Carolina", "SC"), ("South Dakota", "SD"), ("Tennessee", "TN"),
            ("Texas", "TX"), ("Utah", "UT"), ("Vermont", "VT"), ("West Virginia", "WV"), ("Virginia", "VA"),
            ("Washington", "WA"), ("Wisconsin", "WI"), ("Wyoming", "WY"), ("District of Columbia", "DC")
        ];

        // Words that no town is called by themselves: "Port Washington" and "West New York" are towns, not "Port" and "West".
        private static readonly HashSet<string> TownPrefixes = new(StringComparer.OrdinalIgnoreCase)
        {
            "Port","Fort","Ft","Mount","Mt","Point","Lake","New","Old","North","South","East","West"
        };

        private static readonly Regex ZipTokenPattern = new(@"^\d{5}(-\d{4})?$", RegexOptions.Compiled);
        private static readonly Regex NormalizeSpaces = new(@"\s+", RegexOptions.Compiled);

        private static readonly HashSet<string> UnitKeywords = new(StringComparer.OrdinalIgnoreCase)
        {
            "Apt", "Suite", "Ste", "Unit", "#"
        };

        // Post-suffix directional qualifiers that are NOT city/state tokens.
        private static readonly HashSet<string> Directionals = new(StringComparer.OrdinalIgnoreCase)
        {
            "N", "S", "E", "W", "NW", "NE", "SW", "SE"
        };

        public AddressStandardizationService(HttpClient httpClient, ILogger<AddressStandardizationService> logger)
        {
            _httpClient = httpClient;
            _logger = logger;
        }

        private const int MaxRawAddressLength = 1000;

        private static void ValidateLength(string rawAddress)
        {
            if (rawAddress.Length > MaxRawAddressLength)
                throw new ArgumentException(
                    $"Address must be {MaxRawAddressLength} characters or fewer.", nameof(rawAddress));
        }

        public Task<AddressParsedDto> ParseAsync(string rawAddress, CancellationToken cancellationToken = default)
        {
            ArgumentException.ThrowIfNullOrWhiteSpace(rawAddress, nameof(rawAddress));
            ValidateLength(rawAddress);
            var result = ParseAddress(rawAddress);
            return Task.FromResult(result);
        }

        public async Task<AddressValidationResultDto> ValidateAsync(string rawAddress, CancellationToken cancellationToken = default)
        {
            ArgumentException.ThrowIfNullOrWhiteSpace(rawAddress, nameof(rawAddress));
            ValidateLength(rawAddress);

            var parsed = ParseAddress(rawAddress);

            var (matchedAddress, score) = await GeocodeAddressAsync(parsed.StandardizedAddress, cancellationToken);

            if (score < 75.0)
            {
                var fallbackQuery = BuildCityStateZipQuery(parsed);
                if (!string.IsNullOrWhiteSpace(fallbackQuery))
                {
                    _logger.LogWarning(
                        "Full-address geocode score {Score} below 75 (address length {AddressLength}). Retrying with City+State+ZIP.",
                        score, parsed.StandardizedAddress.Length);

                    var (fallbackMatch, fallbackScore) = await GeocodeAddressAsync(fallbackQuery, cancellationToken);
                    if (fallbackScore >= 50.0)
                    {
                        matchedAddress = fallbackMatch;
                        score = fallbackScore;
                    }
                }
            }

            var tier = DetermineConfidenceTier(score);

            return new AddressValidationResultDto
            {
                Parsed = parsed,
                MatchedAddress = matchedAddress,
                Score = score,
                ConfidenceTier = tier
            };
        }

        // Returns ("", 0) when ArcGIS returns no candidates or the request fails.
        private async Task<(string MatchedAddress, double Score)> GeocodeAddressAsync(
            string address, CancellationToken cancellationToken)
        {
            var encoded = Uri.EscapeDataString(address);
            var url = $"{GeocodeUrl}?singleLine={encoded}&f=json&maxLocations=1";

            try
            {
                var response = await _httpClient.GetAsync(url, cancellationToken);
                response.EnsureSuccessStatusCode();

                var parsed = await response.Content.ReadFromJsonAsync<ArcGisGeocodeResponse>(
                    cancellationToken: cancellationToken);

                var top = parsed?.Candidates?.FirstOrDefault();
                if (top is null)
                    return (string.Empty, 0.0);

                return (top.Address ?? string.Empty, top.Score);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (HttpRequestException ex)
            {
                _logger.LogError(ex, "HTTP error geocoding address (length {AddressLength})", address.Length);
                return (string.Empty, 0.0);
            }
        }

        // Mutable cursor over the token array. Pos advances from the head as the house number,
        // street, directional and unit are consumed; End (inclusive) shrinks from the tail as the
        // ZIP and state are consumed, so everything between Pos and End is city (and street/unit).
        private sealed class TokenCursor
        {
            public TokenCursor(string[] tokens)
            {
                Tokens = tokens;
                End = tokens.Length - 1;
            }

            public string[] Tokens { get; }
            public int Pos { get; set; }
            public int End { get; set; }

            public bool HasRemaining => Pos <= End;
            public string Current => Tokens[Pos];
        }

        private sealed class ParsedParts
        {
            public string HouseNumber = string.Empty;
            public string StreetName = string.Empty;
            public string StreetSuffix = string.Empty;
            public string Directional = string.Empty;
            public string Unit = string.Empty;
            public string City = string.Empty;
            public string State = string.Empty;
            public string PostalCode = string.Empty;
        }

        // Commas are treated as whitespace; all parsing is driven by a single flat token array
        // so that comma-delimited and comma-free address formats are handled identically.
        private static AddressParsedDto ParseAddress(string rawAddress)
        {
            var normalised = NormalizeSpaces.Replace(rawAddress.Replace(',', ' ').Trim(), " ");
            var cursor = new TokenCursor(normalised.Split(' ', StringSplitOptions.RemoveEmptyEntries));
            var parts = new ParsedParts();

            ConsumeTail(cursor, parts);
            ConsumeHouseNumber(cursor, parts);
            var suffixFound = ConsumeStreet(cursor, parts);
            ConsumeDirectional(cursor, parts, suffixFound);
            ConsumeUnit(cursor, parts);

            if (cursor.HasRemaining)
            {
                parts.City = ToTitleCase(string.Join(" ", cursor.Tokens[cursor.Pos..(cursor.End + 1)]));
            }

            SplitStateFromCity(parts);

            return BuildStandardized(parts, ComputeConfidence(parts));
        }

        // Consume the ZIP and state from the tail first: this anchors the tail so everything in between is
        // city/street.
        private static void ConsumeTail(TokenCursor cursor, ParsedParts parts)
        {
            var tokens = cursor.Tokens;
            if (cursor.End >= 0 && ZipTokenPattern.IsMatch(tokens[cursor.End]))
            {
                parts.PostalCode = tokens[cursor.End];
                cursor.End--;
            }

            if (cursor.End >= 0 && tokens[cursor.End].Length == 2 && UsStateAbbreviations.Contains(tokens[cursor.End]))
            {
                parts.State = tokens[cursor.End].ToUpperInvariant();
                cursor.End--;
            }
        }

        // A state that is spelled out ("Chicago Illinois") is not found at the tail and ends up behind the city. It is taken
        // from there as long as a city is left, so "New York" alone stays the city.
        private static void SplitStateFromCity(ParsedParts parts)
        {
            if (parts.State.Length > 0)
                return;

            foreach (var (name, abbreviation) in StateNames)
            {
                if (!parts.City.EndsWith(" " + name, StringComparison.OrdinalIgnoreCase))
                    continue;

                var town = parts.City[..^(name.Length + 1)];
                if (!TownPrefixes.Contains(town))
                {
                    parts.City = town;
                    parts.State = abbreviation;
                }

                return;
            }
        }

        // Takes a leading token that starts with a digit and holds only letters and digits (e.g. "123", "123A").
        private static void ConsumeHouseNumber(TokenCursor cursor, ParsedParts parts)
        {
            if (cursor.HasRemaining && cursor.Current.Length > 0
                && char.IsDigit(cursor.Current[0])
                && cursor.Current.All(c => char.IsDigit(c) || char.IsLetter(c)))
            {
                parts.HouseNumber = cursor.Current;
                cursor.Pos++;
            }
        }

        // Walks tokens forward until one is a known street suffix; returns whether a suffix was found.
        private static bool ConsumeStreet(TokenCursor cursor, ParsedParts parts)
        {
            var streetNameTokens = new List<string>();
            var suffixFound = false;

            while (cursor.HasRemaining)
            {
                var tok = cursor.Current;
                if (SuffixMap.TryGetValue(tok, out var expandedSuffix))
                {
                    parts.StreetSuffix = expandedSuffix;
                    cursor.Pos++;
                    suffixFound = true;
                    break;
                }
                streetNameTokens.Add(tok);
                cursor.Pos++;
            }

            // Fallback: with no recognised suffix the forward walk consumed every remaining
            // token (including any city) into the street name. Treat the trailing token as the
            // city so "600 Broadway, Redlands" yields street "Broadway", city "Redlands".
            if (!suffixFound && streetNameTokens.Count >= 2)
            {
                parts.City = ToTitleCase(streetNameTokens[^1]);
                streetNameTokens.RemoveAt(streetNameTokens.Count - 1);
            }

            parts.StreetName = ToTitleCase(string.Join(" ", streetNameTokens));
            return suffixFound;
        }

        // A directional token immediately after the suffix (e.g. "NW" in "Ave NW") is stored
        // separately so it can be placed after the expanded suffix in the standardized address
        // ("Pennsylvania Avenue NW"), not before it. The state and ZIP have already been
        // consumed from the tail, so a directional that doubles as a state code (e.g. "NE")
        // here is unambiguously the directional and must NOT be excluded.
        private static void ConsumeDirectional(TokenCursor cursor, ParsedParts parts, bool suffixFound)
        {
            if (suffixFound && cursor.HasRemaining && Directionals.Contains(cursor.Current))
            {
                parts.Directional = cursor.Current.ToUpperInvariant();
                cursor.Pos++;
            }
        }

        private static void ConsumeUnit(TokenCursor cursor, ParsedParts parts)
        {
            if (!cursor.HasRemaining || !UnitKeywords.Contains(cursor.Current))
                return;

            var keyword = cursor.Current;
            cursor.Pos++;
            if (cursor.HasRemaining)
            {
                parts.Unit = $"{ToTitleCase(keyword)} {cursor.Current.ToUpperInvariant()}";
                cursor.Pos++;
            }
            else
            {
                parts.Unit = ToTitleCase(keyword);
            }
        }

        // Denominator is 6 when no unit is present (unit is optional and not penalised),
        // 7 when a unit was extracted (all 7 components are in play).
        private static double ComputeConfidence(ParsedParts parts)
        {
            var found = 0;
            if (!string.IsNullOrEmpty(parts.HouseNumber)) found++;
            if (!string.IsNullOrEmpty(parts.StreetName)) found++;
            if (!string.IsNullOrEmpty(parts.StreetSuffix)) found++;
            if (!string.IsNullOrEmpty(parts.City)) found++;
            if (!string.IsNullOrEmpty(parts.State)) found++;
            if (!string.IsNullOrEmpty(parts.PostalCode)) found++;

            if (string.IsNullOrEmpty(parts.Unit))
                return found / 6.0;

            return (found + 1) / 7.0;
        }

        // The directional goes after the expanded suffix: "Pennsylvania Avenue NW".
        private static AddressParsedDto BuildStandardized(ParsedParts parts, double parseConfidence)
        {
            var streetPart = string.Join(" ",
                new[] { parts.HouseNumber, parts.StreetName, parts.StreetSuffix, parts.Directional }
                    .Where(s => !string.IsNullOrEmpty(s)));

            var unitPart = string.IsNullOrEmpty(parts.Unit) ? string.Empty : $" {parts.Unit}";
            var localePart = string.Join(", ",
                new[] { parts.City, $"{parts.State} {parts.PostalCode}".Trim() }.Where(s => !string.IsNullOrWhiteSpace(s)));

            var standardized = string.IsNullOrWhiteSpace(localePart)
                ? $"{streetPart}{unitPart}".Trim()
                : $"{streetPart}{unitPart}, {localePart}".Trim();

            return new AddressParsedDto
            {
                HouseNumber = parts.HouseNumber,
                StreetName = parts.StreetName,
                StreetSuffix = parts.StreetSuffix,
                Unit = parts.Unit,
                City = parts.City,
                State = parts.State,
                PostalCode = parts.PostalCode,
                StandardizedAddress = standardized,
                ParseConfidence = parseConfidence
            };
        }

        private static ConfidenceTier DetermineConfidenceTier(double score)
        {
            if (score >= 90.0) return ConfidenceTier.High;
            if (score >= 75.0) return ConfidenceTier.Medium;
            if (score >= 50.0) return ConfidenceTier.Low;
            return ConfidenceTier.Unresolved;
        }

        private static string BuildCityStateZipQuery(AddressParsedDto parsed)
        {
            return string.Join(", ",
                new[] { parsed.City, $"{parsed.State} {parsed.PostalCode}".Trim() }
                    .Where(s => !string.IsNullOrWhiteSpace(s)));
        }

        private static string ToTitleCase(string input)
        {
            if (string.IsNullOrWhiteSpace(input))
                return input;

            var words = input.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            return string.Join(" ", words.Select(w =>
                char.ToUpperInvariant(w[0]) + w[1..].ToLowerInvariant()));
        }
    }
}
