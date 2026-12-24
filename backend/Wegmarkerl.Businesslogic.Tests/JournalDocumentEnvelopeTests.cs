using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public class JournalDocumentEnvelopeTests
{
    [Theory]
    [InlineData(null, "document JSON is required.")]
    [InlineData("  ", "document JSON is required.")]
    [InlineData("{\0}", "document JSON contains invalid characters.")]
    public void Both_validators_reject_unreadable_input_with_their_own_name(string? json, string error)
    {
        var chapter = JournalDocumentValidator.Validate(json, new HashSet<Guid>(), new HashSet<string>(), new Dictionary<string, string?>());
        var book = JournalBookDocumentValidator.Validate(json, new HashSet<Guid>());

        Assert.Equal($"Journal {error}", chapter.Error);
        Assert.Equal($"Book {error}", book.Error);
    }

    [Fact]
    public void Size_limit_counts_utf8_bytes_and_differs_per_document()
    {
        var json = new string('ä', JournalBookDocumentValidator.MaxDocumentUtf8Bytes / 2 + 1);

        var chapter = JournalDocumentValidator.Validate(json, new HashSet<Guid>(), new HashSet<string>(), new Dictionary<string, string?>());
        var book = JournalBookDocumentValidator.Validate(json, new HashSet<Guid>());

        Assert.Equal("Journal document JSON is malformed.", chapter.Error);
        Assert.Equal($"Book document exceeds the maximum size of {JournalBookDocumentValidator.MaxDocumentUtf8Bytes} bytes.", book.Error);
    }
}
