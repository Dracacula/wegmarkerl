using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Wegmarkerl.DataAccess.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class GroupPackingItems : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "group_packing_items",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TripId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    BroughtByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    BagId = table.Column<Guid>(type: "uuid", nullable: true),
                    SortOrder = table.Column<int>(type: "integer", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_group_packing_items", x => x.Id);
                    table.ForeignKey(
                        name: "FK_group_packing_items_packing_bags_BagId",
                        column: x => x.BagId,
                        principalTable: "packing_bags",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_group_packing_items_trips_TripId",
                        column: x => x.TripId,
                        principalTable: "trips",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_group_packing_items_users_BroughtByUserId",
                        column: x => x.BroughtByUserId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_group_packing_items_users_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateIndex(
                name: "IX_group_packing_items_BagId",
                table: "group_packing_items",
                column: "BagId");

            migrationBuilder.CreateIndex(
                name: "IX_group_packing_items_BroughtByUserId",
                table: "group_packing_items",
                column: "BroughtByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_group_packing_items_CreatedByUserId",
                table: "group_packing_items",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_group_packing_items_TripId_SortOrder",
                table: "group_packing_items",
                columns: new[] { "TripId", "SortOrder" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "group_packing_items");
        }
    }
}
