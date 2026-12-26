namespace Portfolio.Common.Constants
{
    /// <summary>
    /// Defaults shared by the change-detection scene endpoint and the synthetic scene generator.
    /// </summary>
    public static class ChangeSceneDefaults
    {
        /// <summary>Default Gaussian noise standard deviation applied to both epochs of the synthetic scene.</summary>
        public const double NoiseLevel = 0.025;

        /// <summary>Seed of the scene the page opens with. Any other seed gives another landscape.</summary>
        public const int Seed = 20260719;

        /// <summary>Highest seed of the scene's random numbers. The lowest is 1.</summary>
        public const int MaxSeed = 2147483646;
    }
}
