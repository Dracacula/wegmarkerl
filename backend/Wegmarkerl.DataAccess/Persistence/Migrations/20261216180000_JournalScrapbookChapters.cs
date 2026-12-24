using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Wegmarkerl.DataAccess.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class JournalScrapbookChapters : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "SharedJournalEnabled",
                table: "trips",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "UseSharedJournal",
                table: "trip_members",
                type: "boolean",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IncludeJournal",
                table: "share_links",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<Guid>(
                name: "JournalChapterId",
                table: "share_links",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "journal_chapters",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TripId = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    SchemaVersion = table.Column<int>(type: "integer", nullable: false),
                    DocumentJson = table.Column<string>(type: "text", nullable: false),
                    Revision = table.Column<int>(type: "integer", nullable: false),
                    UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_journal_chapters", x => x.Id);
                    table.ForeignKey(
                        name: "FK_journal_chapters_trips_TripId",
                        column: x => x.TripId,
                        principalTable: "trips",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_journal_chapters_users_OwnerUserId",
                        column: x => x.OwnerUserId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_share_links_JournalChapterId",
                table: "share_links",
                column: "JournalChapterId");

            migrationBuilder.CreateIndex(
                name: "IX_journal_chapters_OwnerUserId",
                table: "journal_chapters",
                column: "OwnerUserId");

            migrationBuilder.CreateIndex(
                name: "IX_journal_chapters_TripId_OwnerUserId",
                table: "journal_chapters",
                columns: new[] { "TripId", "OwnerUserId" },
                unique: true,
                filter: "\"OwnerUserId\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_journal_chapters_TripId_Shared",
                table: "journal_chapters",
                column: "TripId",
                unique: true,
                filter: "\"OwnerUserId\" IS NULL");

            migrationBuilder.AddForeignKey(
                name: "FK_share_links_journal_chapters_JournalChapterId",
                table: "share_links",
                column: "JournalChapterId",
                principalTable: "journal_chapters",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_share_links_journal_chapters_JournalChapterId",
                table: "share_links");

            migrationBuilder.DropTable(
                name: "journal_chapters");

            migrationBuilder.DropIndex(
                name: "IX_share_links_JournalChapterId",
                table: "share_links");

            migrationBuilder.DropColumn(
                name: "IncludeJournal",
                table: "share_links");

            migrationBuilder.DropColumn(
                name: "JournalChapterId",
                table: "share_links");

            migrationBuilder.DropColumn(
                name: "UseSharedJournal",
                table: "trip_members");

            migrationBuilder.DropColumn(
                name: "SharedJournalEnabled",
                table: "trips");
        }
    }
}
