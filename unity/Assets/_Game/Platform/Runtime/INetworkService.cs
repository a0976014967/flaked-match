
namespace Flaked.Platform
{
    /// <summary>平台网络抽象。v1 单机只提供空实现；正式联机不要走玩家主机。</summary>
    public interface INetworkService
    {
        bool IsConnected { get; }
        void Connect(string address);
        void Disconnect();
        void Send(byte[] payload);
        bool TryReceive(out byte[] payload);
    }
}
