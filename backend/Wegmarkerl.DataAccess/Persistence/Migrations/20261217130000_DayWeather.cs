using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Wegmarkerl.DataAccess.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class DayWeather : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "trip_day_weather",
                columns: table => new
                {
                    TripDayId = table.Column<Guid>(type: "uuid", nullable: false),
                    Date = table.Column<DateOnly>(type: "date", nullable: false),
                    Condition = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    TempMinC = table.Column<double>(type: "double precision", nullable: false),
                    TempMaxC = table.Column<double>(type: "double precision", nullable: false),
                    PrecipitationProbability = table.Column<int>(type: "integer", nullable: true),
                    WindSpeedKmh = table.Column<double>(type: "double precision", nullable: true),
                    LocationLabel = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true),
                    CapturedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_trip_day_weather", x => x.TripDayId);
                    table.ForeignKey(
                        name: "FK_trip_day_weather_trip_days_TripDayId",
                        column: x => x.TripDayId,
                        principalTable: "trip_days",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "trip_day_weather");
        }
    }
}
