namespace Wegmarkerl.Businesslogic.Rules;

public static class JournalDocumentUpgrade
{
    private const string IntroKey = "intro";

    /// <summary>Pure: a v1 input is copied, never mutated; a v2 input is returned as is.</summary>
    public static JournalDocument ToCurrent(JournalDocument raw)
    {
        if (raw.Version >= JournalDocumentValidator.CurrentSchemaVersion)
        {
            return raw;
        }

        var openerPending = raw.GeneratedDayKeys?.Contains(IntroKey) == true;

        JournalPageDoc UpgradePage(JournalPageDoc page)
        {
            string kind;
            if (page.DayId is not null)
            {
                kind = JournalPageKinds.Day;
            }
            else if (openerPending)
            {
                kind = JournalPageKinds.Opener;
                openerPending = false;
            }
            else
            {
                kind = JournalPageKinds.Custom;
            }

            return new JournalPageDoc
            {
                Id = page.Id,
                DayId = page.DayId,
                DayNumber = page.DayNumber,
                Kind = kind,
                ArrangedBy = JournalArrangedBy.User,
                Elements = page.Elements
            };
        }

        // Null pages and collections stay null so the validator reports them as before.
        return new JournalDocument
        {
            Version = JournalDocumentValidator.CurrentSchemaVersion,
            FillMode = JournalFillModes.Autopilot,
            GeneratedDayKeys = raw.GeneratedDayKeys!,
            RemovedDayKeys = [],
            Pages = raw.Pages?.Select(p => p is null ? null! : UpgradePage(p)).ToList()!
        };
    }
}
