// Self-contained IIFE for the Address Standardization & Validation page.
// Uses jQuery and graph.js (both loaded per page before this script).

(function ($) {
    "use strict";

    var PARSE_API    = window.PortfolioApi.routes.addresses.parse;
    var VALIDATE_API = window.PortfolioApi.routes.addresses.validate;
    var SCORE_KEY    = "as_score_history";
    var MAX_SCORES   = 5;
    var DEBOUNCE_MS  = 600;

    var debounceTimer    = null;
    var lastParsedDto    = null;

    var $textarea         = $("#asRawAddress");
    var $charCount        = $("#asCharCount");
    var $btnParse         = $("#asBtnParse");
    var $btnValidate      = $("#asBtnValidate");
    var $analyzingIndicator = $("#asAnalyzingIndicator");
    var $alertBox         = $("#asAlert");
    var $alertMsg         = $("#asAlertMsg");

    var $parsePlaceholder = $("#asParsePlaceholder");
    var $parseResult      = $("#asParseResult");
    var $parseSpinner     = $("#asParseSpinner");
    var $standardized     = $("#asStandardizedAddress");
    var $componentsBody   = $("#asComponentsBody");
    var $confidenceLabel  = $("#asConfidenceLabel");
    var $copyBtn          = $("#asCopyBtn");

    var $validatePlaceholder = $("#asValidatePlaceholder");
    var $validateResult      = $("#asValidateResult");
    var $validateSpinner     = $("#asValidateSpinner");
    var $tierCard            = $("#asTierCard");
    var $tierIcon            = $("#asTierIcon");
    var $tierLabel           = $("#asTierLabel");
    var $tierScore           = $("#asTierScore");
    var $matchedAddress      = $("#asMatchedAddress");
    var $fallbackAlert       = $("#asFallbackAlert");
    var $unresolvedAlert     = $("#asUnresolvedAlert");

    var escapeHtml = window.PortfolioDom.escapeHtml;
    var announce = window.PortfolioUi.announce;

    function dash(val) {
        if (val === null || val === undefined || val === "") {
            return '<span class="theme-text-muted">&mdash;</span>';
        }
        return escapeHtml(val);
    }

    function showAlert(msg) {
        $alertMsg.text(msg);
        $alertBox.removeClass("d-none show");
        requestAnimationFrame(function () { $alertBox.addClass("show"); });
    }

    function hideAlert() {
        $alertBox.removeClass("show").addClass("d-none");
    }

    // Parse / Validate stay disabled only while the textarea is empty; during a request they are
    // marked busy (aria-disabled + click guard) so keyboard focus is not dropped to <body>.
    function syncButtons() {
        var empty = $textarea.val().trim() === "";
        $btnParse.prop("disabled", empty);
        $btnValidate.prop("disabled", empty);
    }

    function beginBusy(region) {
        return window.PortfolioUi.busy({ buttons: [$btnParse[0], $btnValidate[0]], region: region });
    }

    function showAnalyzing(show) {
        if (show) {
            $analyzingIndicator.removeClass("d-none").addClass("as-visible");
        } else {
            $analyzingIndicator.removeClass("as-visible");
            setTimeout(function () {
                if (!$analyzingIndicator.hasClass("as-visible")) {
                    $analyzingIndicator.addClass("d-none");
                }
            }, 260);
        }
    }

    function loadScores() {
        try { return JSON.parse(sessionStorage.getItem(SCORE_KEY) || "[]"); } catch (_) { return []; }
    }

    function saveScores(arr) {
        try { sessionStorage.setItem(SCORE_KEY, JSON.stringify(arr)); } catch (_) {}
    }

    function pushScore(score) {
        var scores = loadScores();
        scores.push(score);
        scores = scores.slice(-MAX_SCORES);
        saveScores(scores);
        renderSparkline(scores);
    }

    // Bar fill and label text come from the status tokens (the text token is contrast-safe in both themes).
    function getConfidenceKind(pct) {
        if (pct >= 0.85) return "success";
        if (pct >= 0.60) return "warning";
        return "danger";
    }

    function updateConfidenceMeter(value) {
        // value: 0.0 – 1.0
        var meter = document.getElementById("confidence-chart");
        if (!meter) return;
        var share = Math.max(0, Math.min(1, value));
        var kind = getConfidenceKind(value);
        var pct = Math.round(value * 100);
        meter.style.setProperty("--share", String(share));
        meter.style.setProperty("--meter", "var(--status-" + kind + "-fill)");
        meter.setAttribute("aria-label", "Parse confidence " + pct + "%");
        $confidenceLabel.text(pct + "% confident").css("color", "var(--status-" + kind + "-text)");
    }

    function renderSparkline(scores) {
        var svg = document.getElementById("as-sparkline");
        if (!svg) return;
        if (!scores || scores.length < 2) {
            var empty = scores && scores.length === 1 ? "Validate one more to see the trend" : "No scores yet";
            window.PortfolioGraph.plot(svg, { height: 150, empty: empty });
            window.PortfolioCharts.describe(svg, empty + ".");
            return;
        }

        var one = function (s) { return window.PortfolioFormat.number(s, { decimals: 1 }); };
        var last = scores.length - 1;
        window.PortfolioGraph.plot(svg, {
            height: 150,
            x: { from: -0.1, to: last + 0.1 },
            y: { to: 100, ticks: [0, 50, 100] },
            line: { points: scores.map(function (s, i) { return [i, s]; }), area: true },
            dots: [{ x: last, y: scores[last] }],
            read: scores.map(function (s, i) { return { x: i, y: s, title: i === last ? "Latest" : (last - i) + " before", value: one(s) }; })
        });
        window.PortfolioCharts.describe(svg, "Recent validation scores, oldest to newest: " + scores.map(one).join(", ") + ".");
    }

    function renderParseResult(dto) {
        lastParsedDto = dto;

        $standardized.text(dto.standardizedAddress || "—");

        var rows = [
            ["House Number", dto.houseNumber],
            ["Street Name",  dto.streetName],
            ["Street Suffix",dto.streetSuffix],
            ["Unit",         dto.unit],
            ["City",         dto.city],
            ["State",        dto.state],
            ["Postal Code",  dto.postalCode]
        ];

        var html = rows.map(function (r) {
            return "<tr><td>" + escapeHtml(r[0]) + "</td><td>" + dash(r[1]) + "</td></tr>";
        }).join("");
        $componentsBody.html(html);

        var pct = typeof dto.parseConfidence === "number" ? dto.parseConfidence : 0;
        updateConfidenceMeter(pct);

        $parsePlaceholder.addClass("d-none");
        $parseResult.removeClass("d-none");
    }

    function announceParsed(dto) {
        announce("Address parsed: " + (dto.standardizedAddress || "no standardized form") + ".");
    }

    // confidenceTier arrives as an integer from the API (System.Text.Json default enum serialization):
    //   0 = High, 1 = Medium, 2 = Low, 3 = Unresolved
    // Integer keys and string keys are both provided so the lookup works regardless of serialization format.
    var tierConfig = {
        High:       { cls: "tier-high",       icon: "fa-circle-check",        label: "High confidence" },
        Medium:     { cls: "tier-medium",      icon: "fa-circle-exclamation",  label: "Medium confidence" },
        Low:        { cls: "tier-low",         icon: "fa-triangle-exclamation",label: "Low confidence" },
        Unresolved: { cls: "tier-unresolved",  icon: "fa-circle-xmark",        label: "Unresolved" },
        0:          { cls: "tier-high",       icon: "fa-circle-check",        label: "High confidence" },
        1:          { cls: "tier-medium",      icon: "fa-circle-exclamation",  label: "Medium confidence" },
        2:          { cls: "tier-low",         icon: "fa-triangle-exclamation",label: "Low confidence" },
        3:          { cls: "tier-unresolved",  icon: "fa-circle-xmark",        label: "Unresolved" }
    };

    function renderValidateResult(dto) {
        var parsed  = dto.parsed;
        var tier    = dto.confidenceTier;
        var score   = dto.score;
        var matched = dto.matchedAddress || "";

        var cfg = tierConfig[tier] || tierConfig.Unresolved;
        $tierCard
            .removeClass("tier-high tier-medium tier-low tier-unresolved")
            .addClass(cfg.cls);
        $tierIcon.html('<i class="fa-solid ' + cfg.icon + '" aria-hidden="true"></i>');
        $tierLabel.text(cfg.label);
        $tierScore.text("Score: " + window.PortfolioFormat.number(score, { decimals: 1 }));

        $matchedAddress.text(matched);

        // Fallback detection: matched address doesn't contain the house number
        var houseNum = (parsed && parsed.houseNumber) ? parsed.houseNumber.trim() : "";
        var isFallback = houseNum !== "" && matched !== "" && matched.indexOf(houseNum) === -1;
        $fallbackAlert.toggleClass("d-none", !isFallback);

        // Unresolved alert — tier may be the integer 3 or the string "Unresolved"
        $unresolvedAlert.toggleClass("d-none", tier !== "Unresolved" && tier !== 3);

        $validatePlaceholder.addClass("d-none");
        $validateResult.removeClass("d-none");

        if (parsed) {
            renderParseResult(parsed);
        }

        pushScore(score);
    }

    function resetValidation() {
        $validateResult.addClass("d-none");
        $validatePlaceholder.removeClass("d-none");
        $fallbackAlert.addClass("d-none");
        $unresolvedAlert.addClass("d-none");
    }

    function callParse(raw) {
        return window.apiFetch(PARSE_API, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ RawAddress: raw })
        });
    }

    function callValidate(raw) {
        return window.apiFetch(VALIDATE_API, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ RawAddress: raw })
        });
    }

    function handleApiError(response) {
        return response.json().then(function (body) {
            showAlert(body.error || "An unexpected error occurred.");
        }).catch(function () {
            showAlert("An unexpected error occurred (status " + response.status + ").");
        });
    }

    // Only the answer to the latest request is shown: it belongs to the text that is in the field now.
    var request = 0;

    function doParse(raw, fromDebounce) {
        var turn = ++request;
        hideAlert();
        var done = null;
        if (fromDebounce) {
            showAnalyzing(true);
        } else {
            $parseSpinner.removeClass("d-none");
            done = beginBusy(document.getElementById("asParseResult"));
        }

        callParse(raw)
            .then(function (resp) {
                if (turn !== request) return undefined;
                if (resp.ok) {
                    return resp.json().then(function (dto) {
                        if (turn !== request) return;
                        renderParseResult(dto);
                        if (!fromDebounce) announceParsed(dto);
                    });
                } else {
                    $parsePlaceholder.removeClass("d-none");
                    $parseResult.addClass("d-none");
                    return handleApiError(resp);
                }
            })
            .catch(function (err) {
                if (window.showToast) window.showToast("Network error: " + err.message, "danger");
                announce("Network error: " + err.message);
            })
            .finally(function () {
                if (turn === request) showAnalyzing(false);
                $parseSpinner.addClass("d-none");
                if (done) done();
            });
    }

    function doValidate(raw) {
        var turn = ++request;
        hideAlert();
        showAnalyzing(false);
        $parseSpinner.removeClass("d-none");
        $validateSpinner.removeClass("d-none");
        var done = beginBusy(document.getElementById("asValidateResult"));

        callValidate(raw)
            .then(function (resp) {
                if (turn !== request) return undefined;
                if (resp.ok) {
                    return resp.json().then(function (dto) {
                        if (turn !== request) return;
                        renderValidateResult(dto);
                        announce((tierConfig[dto.confidenceTier] || tierConfig.Unresolved).label.toLowerCase() +
                            ", score " + window.PortfolioFormat.number(dto.score, { decimals: 1 }) + ".");
                    });
                } else {
                    return handleApiError(resp);
                }
            })
            .catch(function (err) {
                if (window.showToast) window.showToast("Network error: " + err.message, "danger");
            })
            .finally(function () {
                $parseSpinner.addClass("d-none");
                $validateSpinner.addClass("d-none");
                done();
            });
    }

    $textarea.on("input", function () {
        var val = $textarea.val();
        var len = val.length;
        $charCount.text(len + (len === 1 ? " character" : " characters"));

        var hasText = val.trim().length > 0;
        syncButtons();

        resetValidation();

        clearTimeout(debounceTimer);
        if (hasText) {
            debounceTimer = setTimeout(function () {
                doParse(val, true);
            }, DEBOUNCE_MS);
        } else {
            request++; // nothing in the field: an answer on its way has nothing to belong to
            $parsePlaceholder.removeClass("d-none");
            $parseResult.addClass("d-none");
            showAnalyzing(false);
        }
    });

    $btnParse.on("click", function () {
        clearTimeout(debounceTimer);
        var val = $textarea.val().trim();
        if (val) doParse(val, false);
    });

    $btnValidate.on("click", function () {
        clearTimeout(debounceTimer);
        var val = $textarea.val().trim();
        if (val) doValidate(val);
    });

    $(document).on("click", ".as-example-item", function () {
        var addr = $(this).data("address");
        $textarea.val(addr).trigger("input");

        var collapseEl = document.getElementById("asExamples");
        if (collapseEl && window.bootstrap && bootstrap.Collapse) {
            var bsCollapse = bootstrap.Collapse.getInstance(collapseEl);
            if (bsCollapse) {
                bsCollapse.hide();
            } else {
                new bootstrap.Collapse(collapseEl, { toggle: false }).hide();
            }
        }
    });

    $copyBtn.on("click", function () {
        var text = $standardized.text();
        if (!text || text === "—") return;

        navigator.clipboard.writeText(text).then(function () {
            var $icon = $copyBtn.find("i");
            $icon.removeClass("fa-regular fa-copy").addClass("fa-solid fa-check");
            $copyBtn.addClass("text-accent").attr("title", "Copied!");

            if (window.bootstrap && bootstrap.Tooltip) {
                var existingTip = bootstrap.Tooltip.getInstance($copyBtn[0]);
                if (existingTip) existingTip.dispose();
                var tip = new bootstrap.Tooltip($copyBtn[0], {
                    title: "Copied!",
                    trigger: "manual",
                    placement: "top"
                });
                tip.show();
                setTimeout(function () {
                    tip.hide();
                    tip.dispose();
                    $icon.removeClass("fa-solid fa-check").addClass("fa-regular fa-copy");
                    $copyBtn.removeClass("text-accent").attr("title", "Copy to clipboard");
                }, 2000);
            } else {
                setTimeout(function () {
                    $icon.removeClass("fa-solid fa-check").addClass("fa-regular fa-copy");
                    $copyBtn.removeClass("text-accent").attr("title", "Copy to clipboard");
                }, 2000);
            }
        }).catch(function () {
            if (window.showToast) window.showToast("Could not copy to clipboard.", "warning");
        });
    });

    (function init() {
        updateConfidenceMeter(0);

        // Render existing score history (if any from this session)
        renderSparkline(loadScores());
    }());

}(window.jQuery));
