using System.Collections;
using System.Text.Json;
using System.Text.Json.Serialization.Metadata;

namespace Portfolio.Web.Infrastructure;

/// <summary>Refuses a request body with a null inside a list of objects, such as <c>{"points":[null]}</c>.</summary>
/// <remarks>
/// System.Text.Json accepts the null even where the item type is declared non-nullable, and the services
/// would fail on it with a 500. The <see cref="JsonException"/> becomes MVC's usual 400 instead.
/// </remarks>
internal static class NullListItems
{
    /// <summary>A <see cref="DefaultJsonTypeInfoResolver"/> modifier: adds the check to every Portfolio DTO that has such a list.</summary>
    internal static void Refuse(JsonTypeInfo type)
    {
        if (type.Kind != JsonTypeInfoKind.Object ||
            type.Type.Assembly.GetName().Name?.StartsWith("Portfolio.", StringComparison.Ordinal) != true)
            return;

        var lists = type.Properties.Where(p => p.Get is not null && IsListOfObjects(p.PropertyType)).ToList();
        if (lists.Count == 0)
            return;

        type.OnDeserialized = body =>
        {
            foreach (var list in lists)
            {
                if (list.Get!(body) is IEnumerable items && items.Cast<object?>().Any(item => item is null))
                    throw new JsonException($"The list '{list.Name}' must not contain null.");
            }
        };
    }

    private static bool IsListOfObjects(Type type)
    {
        if (type == typeof(string) || !typeof(IEnumerable).IsAssignableFrom(type))
            return false;

        var item = type.IsArray ? type.GetElementType() : type.GetGenericArguments().FirstOrDefault();
        return item is { IsValueType: false };
    }
}
