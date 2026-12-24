using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Wegmarkerl.DataAccess.Persistence.Migrations
{
    /// <summary>Release 0.4.0 marked an old private note with one of two booleans; now it is one field with two values.</summary>
    public partial class JournalOldNoteMark : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Quotes inside a typed text are escaped in the stored JSON, so only the marks themselves match.
            migrationBuilder.Sql("""
                UPDATE journal_chapters
                SET "DocumentJson" = replace(replace("DocumentJson",
                    '"legacyNoteEdited":true', '"legacyNote":"edited"'),
                    '"legacyNote":true', '"legacyNote":"private"')
                WHERE "DocumentJson" LIKE '%"legacyNote%';
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                UPDATE journal_chapters
                SET "DocumentJson" = replace(replace("DocumentJson",
                    '"legacyNote":"edited"', '"legacyNoteEdited":true'),
                    '"legacyNote":"private"', '"legacyNote":true')
                WHERE "DocumentJson" LIKE '%"legacyNote%';
                """);
        }
    }
}
