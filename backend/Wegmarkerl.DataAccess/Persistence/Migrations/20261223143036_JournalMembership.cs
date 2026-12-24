using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Wegmarkerl.DataAccess.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class JournalMembership : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_journal_chapters_TripId_OwnerUserId",
                table: "journal_chapters");

            migrationBuilder.AddColumn<string>(
                name: "JournalState",
                table: "trip_members",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "None");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "JournalStateChangedAt",
                table: "trip_members",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "ArchivedAt",
                table: "journal_chapters",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "CopyCausedByUserId",
                table: "journal_chapters",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CopyReason",
                table: "journal_chapters",
                type: "character varying(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "State",
                table: "journal_chapters",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "Active");

            migrationBuilder.Sql("""
                UPDATE trip_members AS m
                SET "JournalState" = CASE
                        WHEN m."UseSharedJournal" IS NULL THEN 'Invited'
                        WHEN m."UseSharedJournal" THEN 'Joined'
                        ELSE 'Left'
                    END,
                    "JournalStateChangedAt" = now()
                FROM trips AS t
                WHERE t."Id" = m."TripId" AND t."SharedJournalEnabled" AND m."Role" = 'Editor';
                """);

            migrationBuilder.Sql("""
                UPDATE journal_chapters AS c
                SET "State" = 'Archived', "ArchivedAt" = now()
                FROM trips AS t, trip_members AS m
                WHERE t."Id" = c."TripId" AND t."SharedJournalEnabled"
                    AND m."TripId" = c."TripId" AND m."UserId" = c."OwnerUserId"
                    AND (m."Role" = 'Owner' OR m."JournalState" = 'Joined');
                """);

            // A shared chapter kept while sharing is off belongs to nobody any more: the longest-standing owner gets it.
            migrationBuilder.Sql("""
                UPDATE journal_chapters AS c
                SET "OwnerUserId" = o."UserId", "State" = 'Archived', "ArchivedAt" = now()
                FROM trips AS t,
                    (SELECT DISTINCT ON ("TripId") "TripId", "UserId"
                     FROM trip_members
                     WHERE "Role" = 'Owner'
                     ORDER BY "TripId", "AddedAt", "UserId") AS o
                WHERE t."Id" = c."TripId" AND NOT t."SharedJournalEnabled"
                    AND o."TripId" = c."TripId" AND c."OwnerUserId" IS NULL;
                """);

            migrationBuilder.DropColumn(
                name: "UseSharedJournal",
                table: "trip_members");

            migrationBuilder.CreateIndex(
                name: "IX_journal_chapters_TripId_OwnerUserId",
                table: "journal_chapters",
                columns: new[] { "TripId", "OwnerUserId" },
                unique: true,
                filter: "\"OwnerUserId\" IS NOT NULL AND \"State\" = 'Active'");

            migrationBuilder.CreateIndex(
                name: "IX_journal_chapters_TripId_OwnerUserId_Waiting",
                table: "journal_chapters",
                columns: new[] { "TripId", "OwnerUserId" },
                unique: true,
                filter: "\"State\" = 'Waiting'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_journal_chapters_TripId_OwnerUserId",
                table: "journal_chapters");

            migrationBuilder.DropIndex(
                name: "IX_journal_chapters_TripId_OwnerUserId_Waiting",
                table: "journal_chapters");

            migrationBuilder.AddColumn<bool>(
                name: "UseSharedJournal",
                table: "trip_members",
                type: "boolean",
                nullable: true);

            migrationBuilder.Sql("""
                UPDATE trip_members
                SET "UseSharedJournal" = CASE
                        WHEN "JournalState" = 'Joined' THEN TRUE
                        WHEN "JournalState" IN ('Declined', 'Left', 'Removed') THEN FALSE
                    END;
                """);

            // The older schema has room for one own chapter per person and trip.
            migrationBuilder.Sql("""DELETE FROM journal_chapters WHERE "State" <> 'Active';""");

            migrationBuilder.DropColumn(
                name: "JournalState",
                table: "trip_members");

            migrationBuilder.DropColumn(
                name: "JournalStateChangedAt",
                table: "trip_members");

            migrationBuilder.DropColumn(
                name: "ArchivedAt",
                table: "journal_chapters");

            migrationBuilder.DropColumn(
                name: "CopyCausedByUserId",
                table: "journal_chapters");

            migrationBuilder.DropColumn(
                name: "CopyReason",
                table: "journal_chapters");

            migrationBuilder.DropColumn(
                name: "State",
                table: "journal_chapters");

            migrationBuilder.CreateIndex(
                name: "IX_journal_chapters_TripId_OwnerUserId",
                table: "journal_chapters",
                columns: new[] { "TripId", "OwnerUserId" },
                unique: true,
                filter: "\"OwnerUserId\" IS NOT NULL");
        }
    }
}
