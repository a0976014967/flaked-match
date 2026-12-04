
using System;

namespace Flaked.Platform
{
    public interface IAssetLoader
    {
        void LoadAsync(string address, Action<object> onLoaded);
    }
}
