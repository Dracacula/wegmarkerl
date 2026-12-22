using System.Text.Json;

namespace Wegmarkerl.Businesslogic.Rules;

public static class JournalBookDocumentUpgrade
{
    public static JournalBookDocument ToCurrent(JournalBookDocument raw)
    {
        if (raw.Version != JournalBookDocumentValidator.LegacyVersion)
        {
            return raw;
        }

        // Copied through the serializer so that no newly added field gets lost.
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
