using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Wegmarkerl.DataAccess.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class JournalBook : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "journal_book_covers");

            migrationBuilder.CreateTable(
                name: "journal_books",
                columns: table => new
                {
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    DocumentJson = table.Column<string>(type: "text", nullable: false),
                    Revision = table.Column<int>(type: "integer", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_journal_books", x => x.UserId);
                    table.ForeignKey(
                        name: "FK_journal_books_users_UserId",
                        column: x => x.UserId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "journal_books");

            migrationBuilder.CreateTable(
                name: "journal_book_covers",
                columns: table => new
                {
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    CoverPhotoAttachmentId = table.Column<Guid>(type: "uuid", nullable: true),
                    CoverColor = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    Emblem = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    Embossed = table.Column<bool>(type: "boolean", nullable: false),
                    GoldFoil = table.Column<bool>(type: "boolean", nullable: false),
                    Subtitle = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    Title = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_journal_book_covers", x => x.UserId);
                    table.ForeignKey(
                        name: "FK_journal_book_covers_attachments_CoverPhotoAttachmentId",
                        column: x => x.CoverPhotoAttachmentId,
                        principalTable: "attachments",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_journal_book_covers_users_UserId",
                        column: x => x.UserId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_journal_book_covers_CoverPhotoAttachmentId",
                table: "journal_book_covers",
                column: "CoverPhotoAttachmentId");
        }
    }
}
