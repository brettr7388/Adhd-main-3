using System.Net.NetworkInformation;
using Canvas.DataFetcher;
using Google.Protobuf.WellKnownTypes;
using Grpc.Core;


namespace GrpcCanvas
{
    public class CanvasService : Canvas.CanvasBase
    {
        private readonly ILogger<CanvasService> Logger;   
        private readonly IDataFetcher DataFetcher;

        public CanvasService(ILogger<CanvasService> logger, IDataFetcher dataFetcher)
        {
            this.Logger = logger;
            this.DataFetcher = dataFetcher;
        }

        public override async Task<FetchClassReply> FetchClasses(FetchClassRequest request, ServerCallContext context)
        {
            string jwt = (string)context.UserState["jwt"];
            string userId = (string)context.UserState["userId"];

            List<CourseRecord> classes = await DataFetcher.GetCurrentCourses(userId, jwt);
            var reply = new FetchClassReply();

            foreach (var c in classes)
            {
                reply.ClassRecordList.Add(new ClassRecord
                {
                    Id = c.Id,
                    Name = c.Name,
                    Time =  Timestamp.FromDateTime(c.EndAt!.Value.UtcDateTime)
                });
            }

            return reply;
        }

        public override async Task<FetchAssignmentsReply> FetchAssignments(FetchAssignmentsRequest request, ServerCallContext context)
        {
            string jwt = (string)context.UserState["jwt"];
            string userId = (string)context.UserState["userId"];

            List<CanvasAssignmentRecord> assignments = await DataFetcher.GetAssignments(userId, jwt);
            var reply = new FetchAssignmentsReply();

            foreach (var a in assignments)
            {
                var rec = new AssignmentRecord
                {
                    Id = a.Id ?? "",
                    Description = a.Description ?? "",
                    PointsPossible = a.PointsPossible,

                    CreatedAt = a.CreatedAt.HasValue ? Timestamp.FromDateTimeOffset(a.CreatedAt.Value) : Timestamp.FromDateTimeOffset(DateTimeOffset.MinValue),

                    GraderCount = a.GraderCount,
                    AssignmentGroupId = a.AssignmentGroupId,
                    AllowedAttempts = a.AllowedAttempts,

                    CourseId = a.CourseId,
                    Name = a.Name ?? "",

                    HasSubmittedSubmissions = a.HasSubmittedSubmissions,
                    IsQuizAssignment = a.IsQuizAssignment,

                    HtmlUrl = a.HtmlUrl ?? "",
                    RequireLockdownBrowser = a.RequireLockdownBrowser
                };

                if (a.DueAt.HasValue)
                    rec.DueAt = Timestamp.FromDateTimeOffset(a.DueAt.Value);

                if (a.LockAt.HasValue)
                    rec.LockAt = Timestamp.FromDateTimeOffset(a.LockAt.Value);

                if (a.SubmissionTypes is { Length: > 0 })
                    rec.SubmissionTypes.AddRange(a.SubmissionTypes);

                reply.AssignmentRecordList.Add(rec);
            }


            return reply;
        }



    }   // EOC
}   // EON
