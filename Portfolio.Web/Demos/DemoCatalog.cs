namespace Portfolio.Web.Demos;

/// <summary>What a demo is about. The list of demos is sorted by this, in this order.</summary>
public enum DemoGroup
{
    /// <summary>Addresses, homes and states.</summary>
    Places,

    /// <summary>Ways over a street network.</summary>
    Routes,

    /// <summary>Terrain and imagery.</summary>
    Land,

    /// <summary>Points and shapes.</summary>
    Patterns,

    /// <summary>Running a plant, a power grid, an insurance book.</summary>
    Operations
}

/// <summary>One demo, as the home page, the list of demos and the demo's own two pages show it.</summary>
/// <param name="Slug">The folder under <c>Pages/Projects</c>, and the name of the drawing in <c>wwwroot/img/demos.svg</c>.</param>
/// <param name="Title">The name of the demo.</param>
/// <param name="Line">What it does, in a few words. Stands under the name.</param>
/// <param name="Summary">What it does, in a sentence. Stands on the page that explains how it works.</param>
/// <param name="Group">What it is about.</param>
/// <param name="FullMap">Whether its map fills the window, with the title and the controls on glass over it (<c>mapped.css</c>).</param>
public sealed record Demo(string Slug, string Title, string Line, string Summary, DemoGroup Group, bool FullMap = false)
{
    /// <summary>The address of the demo.</summary>
    public string Url => $"/Projects/{Slug}";

    /// <summary>The address of the page that explains how the demo works.</summary>
    public string DetailsUrl => $"/Projects/{Slug}/Details";
}

/// <summary>Every demo on the site. A new demo needs an entry here, a drawing and its two pages.</summary>
public static class DemoCatalog
{
    /// <summary>All demos, in the order they are listed.</summary>
    public static IReadOnlyList<Demo> All { get; } =
    [
        new Demo("StateExplorer", "US State Explorer",
            "Compare and save states.",
            "Explore, compare and save U.S. states on an ArcGIS map with an ASP.NET Core backend.",
            DemoGroup.Places, FullMap: true),
        new Demo("HomeFinder", "Smart Home Finder",
            "The ten best matches in Redlands.",
            "Ranks homes in Redlands, California by what matters to you, with weighted preferences and one composite score.",
            DemoGroup.Places, FullMap: true),
        new Demo("BatchGeocoding", "Batch Geocoding",
            "Addresses in, coordinates out.",
            "Geocodes a CSV of addresses in one go through ArcGIS, with match rates, scores and an export.",
            DemoGroup.Places),
        new Demo("ReverseGeocoding", "Reverse Geocoding",
            "Click the map. Get the address.",
            "Finds the address or place at any point on an ArcGIS map and keeps your recent lookups.",
            DemoGroup.Places, FullMap: true),
        new Demo("AddressStandardization", "Address Standardization",
            "Messy addresses, tidied up.",
            "Splits a freeform address into its parts, then validates and scores it against ArcGIS geocoding.",
            DemoGroup.Places),

        new Demo("Network", "Route Planner",
            "The shortest way to Esri HQ.",
            "Finds the shortest path with Dijkstra or A* over the real street network of Redlands, California.",
            DemoGroup.Routes, FullMap: true),
        new Demo("Fleet", "Fleet Route Optimizer",
            "Every delivery, fewer miles.",
            "Plans delivery routes with vehicle capacities and time windows over the real Redlands street network.",
            DemoGroup.Routes, FullMap: true),
        new Demo("Response", "Emergency Response Coverage",
            "Where the fire stations should be.",
            "Sites fire stations over a real street network, with drive-time areas and p-median optimization scored on the NFPA 1710 standard.",
            DemoGroup.Routes, FullMap: true),
        new Demo("GeoStream", "Live Location Stream",
            "GPS points, sorted as they come in.",
            "Groups GPS events into grid cells and flags the ones that move too fast.",
            DemoGroup.Routes),

        new Demo("Terrain", "Terrain Analyzer",
            "Sun and shade on a landscape.",
            "Turns a grid of elevations into a hillshade, and weighted points into a heatmap.",
            DemoGroup.Land),
        new Demo("Viewshed", "Viewshed Analyzer",
            "What you can see from here.",
            "Traces lines of sight over a terrain grid to show what an observer can and can't see.",
            DemoGroup.Land),
        new Demo("Change", "Change Detection",
            "Two images. What changed?",
            "Compares two satellite scenes with Change Vector Analysis, an automatic threshold and speckle removal, and outlines what changed.",
            DemoGroup.Land),

        new Demo("Clustering", "Hotspot Clusterer",
            "Finds the crowds in the noise.",
            "Groups incident points into hotspots by density with DBSCAN and sets the stray ones apart.",
            DemoGroup.Patterns),
        new Demo("Overlay", "Zone Tagger",
            "Which point is in which zone?",
            "Tags points with the zone they fall in, a point-in-polygon spatial join, and colors the zones by count.",
            DemoGroup.Patterns),
        new Demo("Geometry", "Geometry Toolkit",
            "Triangles and clipped shapes.",
            "Triangulates point sets and clips polygons with a small computational geometry kernel.",
            DemoGroup.Patterns),

        new Demo("CatRisk", "Catastrophe Risk Analyzer",
            "What a wildfire could cost.",
            "Models insured wildfire losses with ring accumulation, a Monte Carlo event simulation and the exceedance probability curve.",
            DemoGroup.Operations),
        new Demo("Outage", "Outage Manager",
            "Find the fault. Restore the power.",
            "Traces a fault through an electric distribution network, finds the devices that isolate it and plans the switching.",
            DemoGroup.Operations),
        new Demo("PlantOperationsDashboard", "Plant Operations",
            "Orders, shipments and stock.",
            "Runs a fiberglass ducting plant: orders, shipments on a map, inventory with a transaction log, and revenue.",
            DemoGroup.Operations)
    ];

    /// <summary>The demo with this folder name.</summary>
    /// <exception cref="InvalidOperationException">There is none, or more than one.</exception>
    public static Demo Find(string slug) =>
        All.Single(d => string.Equals(d.Slug, slug, StringComparison.Ordinal));

    /// <summary>
    /// The demo a Razor page belongs to: <c>/Projects/Terrain/Index</c> and <c>/Projects/Terrain/Details</c> give Terrain,
    /// every other page gives <c>null</c>.
    /// </summary>
    public static Demo? ForPage(string? page) =>
        page?.Split('/') is ["", "Projects", var slug, _]
            ? All.SingleOrDefault(d => string.Equals(d.Slug, slug, StringComparison.Ordinal))
            : null;
}
