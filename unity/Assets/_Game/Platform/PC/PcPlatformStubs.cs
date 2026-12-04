
using System;
using Flaked.Platform;
using UnityEngine;

namespace Flaked.Platform.PC
{
    public sealed class PcNetworkService : INetworkService
    {
        public bool IsConnected => false;
        public void Connect(string address) { }
        public void Disconnect() { }
        public void Send(byte[] payload) { }
        public bool TryReceive(out byte[] payload)
        {
            payload = null;
            return false;
        }
    }

    public sealed class PcLoginService : ILoginService
    {
        public int LocalPlayerId { get; private set; } = 1;
        public string DisplayName { get; private set; } = "玩家";
        public void EnsureLocalIdentity()
        {
            LocalPlayerId = 1;
            DisplayName = "玩家";
        }
    }

    public sealed class PcStorageService : IStorageService
    {
        public void SetString(string key, string value) => PlayerPrefs.SetString(key, value);
        public string GetString(string key, string fallback) => PlayerPrefs.HasKey(key) ? PlayerPrefs.GetString(key) : fallback;
    }

    public sealed class PcAudioService : IAudioService
    {
        private float _volume = 1f;
        public void Play(string id) { }
        public void SetVolume(float volume) => _volume = Mathf.Clamp01(volume);
    }

    public sealed class PcAssetLoader : IAssetLoader
    {
        public void LoadAsync(string address, Action<object> onLoaded) => onLoaded?.Invoke(null);
    }
}
