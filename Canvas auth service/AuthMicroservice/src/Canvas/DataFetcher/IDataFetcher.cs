namespace Canvas.DataFetcher
{
    public interface IDataFetcher
    {
        public Task<List<CourseRecord>> GetCurrentCourses(string id, string JwtToken);
        public Task<List<CanvasAssignmentRecord>> GetAssignments(string id, string JwtToken);


    }
}
