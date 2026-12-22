using System.Text.Json;

namespace Wegmarkerl.Businesslogic.Rules;

public static class JournalBookDocumentUpgrade
{
    /// <summary>Pure: a v1 input is copied with the v3 defaults and never mutated; any other version is returned as is, for the validator to judge.</summary>
    public static JournalBookDocument ToCurrent(JournalBookDocument raw)
    {
        if (raw.Version != JournalBookDocumentValidator.LegacyVersion)
        {
            return raw;
        }

        // Deep copy through the serializer, so a field added to the model can never be dropped by a hand-written copy.
        var doc = JsonSerializer.Deserialize<JournalBookDocument>(
            JsonSerializer.Serialize(raw, JournalDocumentJson.SerializerOptions),
            JournalDocumentJson.SerializerOptions)!;
        doc.Version = JournalBookDocumentValidator.CurrentVersion;
        // Null sections stay null so the validator reports them as before.
        if (doc.Cover is not null)
        {
            doc.Cover.LabelShape = JournalCatalog.DefaultLabelShape;
            doc.Cover.LabelPaper = JournalCatalog.DefaultLabelPaper;
            doc.Cover.WindowShape = JournalCatalog.DefaultWindowShape;
        }

        if (doc.Bookplate is not null)
        {
            doc.Bookplate.Design = JournalCatalog.DefaultBookplateDesign;
        }

        if (doc.Contents is not null)
        {
            doc.Contents.Design = JournalCatalog.DefaultContentsDesign;
        }

        doc.Markers = [];
        doc.Ribbon = null;
        return doc;
    }
}
