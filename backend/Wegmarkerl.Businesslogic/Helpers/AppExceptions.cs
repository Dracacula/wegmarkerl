using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Helpers;

public abstract class AppException(string message, int statusCode, string title) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
    public string Title { get; } = title;
}

public sealed class NotFoundException(string message) : AppException(message, 404, "Not Found");
public sealed class ForbiddenException(string message) : AppException(message, 403, "Forbidden");
public sealed class UnauthorizedException(string message) : AppException(message, 401, "Unauthorized");
public sealed class ValidationException(string message) : AppException(message, 400, "Validation Error");
/// <summary>Google refused the Maps Platform key; carries a code the admin UI translates.</summary>
public sealed class GoogleKeyException(GoogleKeyProblem problem)
    : AppException($"Google rejected the API key ({problem.Code}{(problem.Api is null ? "" : $", {problem.Api}")}).", 400, "Validation Error")
{
    public GoogleKeyProblem Problem { get; } = problem;
}

public sealed class ConflictException(string message) : AppException(message, 409, "Conflict");
public sealed class JournalConflictException(string message, JournalChapterDto latestChapter)
    : AppException(message, 409, "Conflict")
{
    public JournalChapterDto LatestChapter { get; } = latestChapter;
}
public sealed class JournalMembershipConflictException(string message, JournalChapterStateDto state)
    : AppException(message, 409, "Conflict")
{
    public JournalChapterStateDto State { get; } = state;
}
public sealed class JournalPeopleConflictException(string message, JournalPeopleDto people)
    : AppException(message, 409, "Conflict")
{
    public JournalPeopleDto People { get; } = people;
}
public sealed class JournalBookConflictException(string message, JournalBookDto latest)
    : AppException(message, 409, "Conflict")
{
    public JournalBookDto Latest { get; } = latest;
}
public sealed class TooManyRequestsException(string message) : AppException(message, 429, "Too Many Requests");
