using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Wegmarkerl.DataAccess.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PackingLists : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "packing_lists",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    TripId = table.Column<Guid>(type: "uuid", nullable: true),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: true),
                    NormalizedName = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_packing_lists", x => x.Id);
                    table.ForeignKey(
                        name: "FK_packing_lists_trip_members_TripId_UserId",
                        columns: x => new { x.TripId, x.UserId },
                        principalTable: "trip_members",
                        principalColumns: new[] { "TripId", "UserId" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_packing_lists_users_UserId",
                        column: x => x.UserId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "packing_bags",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    PackingListId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    SortOrder = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_packing_bags", x => x.Id);
                    table.ForeignKey(
                        name: "FK_packing_bags_packing_lists_PackingListId",
                        column: x => x.PackingListId,
                        principalTable: "packing_lists",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "packing_categories",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    PackingListId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    NormalizedName = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    SortOrder = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_packing_categories", x => x.Id);
                    table.ForeignKey(
                        name: "FK_packing_categories_packing_lists_PackingListId",
                        column: x => x.PackingListId,
                        principalTable: "packing_lists",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "packing_dismissals",
                columns: table => new
                {
                    PackingListId = table.Column<Guid>(type: "uuid", nullable: false),
                    NormalizedName = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_packing_dismissals", x => new { x.PackingListId, x.NormalizedName });
                    table.ForeignKey(
                        name: "FK_packing_dismissals_packing_lists_PackingListId",
                        column: x => x.PackingListId,
                        principalTable: "packing_lists",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "packing_items",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    PackingCategoryId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    BagId = table.Column<Guid>(type: "uuid", nullable: true),
                    SortOrder = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_packing_items", x => x.Id);
                    table.ForeignKey(
                        name: "FK_packing_items_packing_bags_BagId",
                        column: x => x.BagId,
                        principalTable: "packing_bags",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_packing_items_packing_categories_PackingCategoryId",
                        column: x => x.PackingCategoryId,
                        principalTable: "packing_categories",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_packing_bags_PackingListId_SortOrder",
                table: "packing_bags",
                columns: new[] { "PackingListId", "SortOrder" });

            migrationBuilder.CreateIndex(
                name: "IX_packing_categories_PackingListId_NormalizedName",
                table: "packing_categories",
                columns: new[] { "PackingListId", "NormalizedName" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_packing_items_BagId",
                table: "packing_items",
                column: "BagId");

            migrationBuilder.CreateIndex(
                name: "IX_packing_items_PackingCategoryId_SortOrder",
                table: "packing_items",
                columns: new[] { "PackingCategoryId", "SortOrder" });

            migrationBuilder.CreateIndex(
                name: "IX_packing_lists_TripId_UserId",
                table: "packing_lists",
                columns: new[] { "TripId", "UserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_packing_lists_UserId_NormalizedName",
                table: "packing_lists",
                columns: new[] { "UserId", "NormalizedName" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "packing_dismissals");

            migrationBuilder.DropTable(
                name: "packing_items");

            migrationBuilder.DropTable(
                name: "packing_bags");

            migrationBuilder.DropTable(
                name: "packing_categories");

            migrationBuilder.DropTable(
                name: "packing_lists");
        }
    }
}
