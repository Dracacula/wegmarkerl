using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Wegmarkerl.DataAccess.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class GroupPackingCategories : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "group_packing_categories",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TripId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    NormalizedName = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    SortOrder = table.Column<int>(type: "integer", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_group_packing_categories", x => x.Id);
                    table.ForeignKey(
                        name: "FK_group_packing_categories_trips_TripId",
                        column: x => x.TripId,
                        principalTable: "trips",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_group_packing_categories_users_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateIndex(
                name: "IX_group_packing_categories_CreatedByUserId",
                table: "group_packing_categories",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_group_packing_categories_TripId_NormalizedName",
                table: "group_packing_categories",
                columns: new[] { "TripId", "NormalizedName" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_group_packing_categories_TripId_SortOrder",
                table: "group_packing_categories",
                columns: new[] { "TripId", "SortOrder" });

            migrationBuilder.AddColumn<Guid>(
                name: "GroupPackingCategoryId",
                table: "group_packing_items",
                type: "uuid",
                nullable: true);

            migrationBuilder.Sql(
                """
                INSERT INTO group_packing_categories ("Id", "TripId", "Name", "NormalizedName", "SortOrder", "CreatedByUserId", "CreatedAt")
                SELECT
                    gen_random_uuid(),
                    src."TripId",
                    'For the group',
                    'FOR THE GROUP',
                    0,
                    NULL,
                    src."MinCreatedAt"
                FROM (
                    SELECT "TripId", MIN("CreatedAt") AS "MinCreatedAt"
                    FROM group_packing_items
                    GROUP BY "TripId"
                ) AS src
                WHERE NOT EXISTS (
                    SELECT 1
                    FROM group_packing_categories c
                    WHERE c."TripId" = src."TripId"
                      AND c."NormalizedName" = 'FOR THE GROUP'
                );

                UPDATE group_packing_items i
                SET "GroupPackingCategoryId" = c."Id"
                FROM group_packing_categories c
                WHERE i."TripId" = c."TripId"
                  AND c."NormalizedName" = 'FOR THE GROUP'
                  AND i."GroupPackingCategoryId" IS NULL;
                """);

            migrationBuilder.AlterColumn<Guid>(
                name: "GroupPackingCategoryId",
                table: "group_packing_items",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_group_packing_items_GroupPackingCategoryId_SortOrder",
                table: "group_packing_items",
                columns: new[] { "GroupPackingCategoryId", "SortOrder" });

            migrationBuilder.AddForeignKey(
                name: "FK_group_packing_items_group_packing_categories_GroupPackingCa~",
                table: "group_packing_items",
                column: "GroupPackingCategoryId",
                principalTable: "group_packing_categories",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_group_packing_items_group_packing_categories_GroupPackingCa~",
                table: "group_packing_items");

            migrationBuilder.DropTable(
                name: "group_packing_categories");

            migrationBuilder.DropIndex(
                name: "IX_group_packing_items_GroupPackingCategoryId_SortOrder",
                table: "group_packing_items");

            migrationBuilder.DropColumn(
                name: "GroupPackingCategoryId",
                table: "group_packing_items");
        }
    }
}
