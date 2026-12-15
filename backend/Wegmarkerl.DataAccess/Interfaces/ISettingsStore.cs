using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.DataAccess.Interfaces;

public interface ISettingsStore
{
    long Version { get; }
    Task<RuntimeSettings> GetAsync(CancellationToken cancellationToken = default);
    Task<RuntimeSettings> UpdateAsync(UpdateAdminSettingsRequest request, Guid updatedByUserId, CancellationToken cancellationToken = default);
    Task EnsureDefaultsAsync(CancellationToken cancellationToken = default);
}
