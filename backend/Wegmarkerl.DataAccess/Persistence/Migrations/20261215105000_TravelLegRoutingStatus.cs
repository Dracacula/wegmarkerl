using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Wegmarkerl.DataAccess.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class TravelLegRoutingStatus : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "RouteVersion",
                table: "travel_legs",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<string>(
                name: "RoutingStatus",
                table: "travel_legs",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "None");

            migrationBuilder.Sql(
                """
                UPDATE travel_legs
                SET "RoutingStatus" = CASE
                    WHEN "IsManualOverride" = TRUE THEN 'Manual'
                    WHEN "RouteGeoJson" IS NOT NULL THEN 'Calculated'
                    WHEN "DistanceMeters" IS NOT NULL OR "DurationMinutes" IS NOT NULL THEN 'Fallback'
                    ELSE 'None'
                END;
                """);

            migrationBuilder.CreateIndex(
                name: "IX_travel_legs_RoutingStatus",
                table: "travel_legs",
                column: "RoutingStatus");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_travel_legs_RoutingStatus",
                table: "travel_legs");

            migrationBuilder.DropColumn(
                name: "RouteVersion",
                table: "travel_legs");

            migrationBuilder.DropColumn(
                name: "RoutingStatus",
                table: "travel_legs");
        }
    }
}
