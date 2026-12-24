namespace Wegmarkerl.API.Middleware;

/// <summary>
/// Compresses the answer of this endpoint. Never put it on an answer that holds a token:
/// compression would let someone who watches the connection work it out (BREACH).
/// </summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class CompressedAnswerAttribute : Attribute;
