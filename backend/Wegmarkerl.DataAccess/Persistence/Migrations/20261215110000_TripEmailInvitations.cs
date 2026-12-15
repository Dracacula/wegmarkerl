using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Wegmarkerl.DataAccess.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class TripEmailInvitations : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "trip_email_invitations",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TripId = table.Column<Guid>(type: "uuid", nullable: false),
                    Email = table.Column<string>(type: "character varying(320)", maxLength: 320, nullable: false),
                    Role = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    InvitedByUserId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_trip_email_invitations", x => x.Id);
                    table.ForeignKey(
                        name: "FK_trip_email_invitations_trips_TripId",
                        column: x => x.TripId,
                        principalTable: "trips",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_trip_email_invitations_Email",
                table: "trip_email_invitations",
                column: "Email");

            migrationBuilder.CreateIndex(
                name: "IX_trip_email_invitations_TripId_Email",
                table: "trip_email_invitations",
                columns: new[] { "TripId", "Email" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "trip_email_invitations");
        }
    }
}
