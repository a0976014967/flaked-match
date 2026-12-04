
using System;
using Flaked.Platform;

namespace Flaked.Platform.WeChat
{
    /// <summary>
    /// 后期微信小游戏实现的空壳。玩法代码不得直接引用本命名空间。
    /// 接入时请查阅微信官方 Unity 转换文档，不要臆造 API。
    /// </summary>
    public sealed class WeChatPlatformPlaceholder
    {
        public static void NotImplemented(string name)
        {
            throw new NotImplementedException("微信平台能力尚未实现：" + name);
        }
    }
}
