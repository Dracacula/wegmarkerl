using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Wegmarkerl.DataAccess.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddStopIsTimeFixed : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "IsTimeFixed",
                table: "trip_stops",
                type: "boolean",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "IsTimeFixed",
                table: "trip_stops");
        }
    }
}
