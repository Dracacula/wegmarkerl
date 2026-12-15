using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Wegmarkerl.DataAccess.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class P1SecurityHardening : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_external_logins_Provider_Subject",
                table: "external_logins");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "RouteComputedAt",
                table: "travel_legs",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Issuer",
                table: "external_logins",
                type: "character varying(500)",
                maxLength: 500,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateIndex(
                name: "IX_external_logins_Provider_Issuer_Subject",
                table: "external_logins",
                columns: new[] { "Provider", "Issuer", "Subject" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_external_logins_Provider_Issuer_Subject",
                table: "external_logins");

            migrationBuilder.DropColumn(
                name: "RouteComputedAt",
                table: "travel_legs");

            migrationBuilder.DropColumn(
                name: "Issuer",
                table: "external_logins");

            migrationBuilder.CreateIndex(
                name: "IX_external_logins_Provider_Subject",
                table: "external_logins",
                columns: new[] { "Provider", "Subject" },
                unique: true);
        }
    }
}
