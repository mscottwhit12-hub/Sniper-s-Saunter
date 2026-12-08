// Works with the new Input System (Unity 6 default) or the legacy Input Manager.
using UnityEngine;
#if ENABLE_INPUT_SYSTEM
using UnityEngine.InputSystem;
#endif

namespace Sniper
{
    public static class InputShim
    {
        public enum K { W, A, S, D, Up, Down, Left, Right, Shift, Space, R, M, T, K, Digit1, Digit2, Digit3, F, Digit4, Digit5, P, E, O, X, H }

#if ENABLE_INPUT_SYSTEM
        static Key Map(K k)
        {
            switch (k)
            {
                case K.W: return Key.W; case K.A: return Key.A; case K.S: return Key.S; case K.D: return Key.D;
                case K.Up: return Key.UpArrow; case K.Down: return Key.DownArrow; case K.Left: return Key.LeftArrow; case K.Right: return Key.RightArrow;
                case K.Shift: return Key.LeftShift; case K.Space: return Key.Space; case K.R: return Key.R; case K.M: return Key.M;
                case K.T: return Key.T; case K.K: return Key.K; case K.Digit1: return Key.Digit1; case K.Digit2: return Key.Digit2; case K.Digit3: return Key.Digit3; case K.Digit4: return Key.Digit4; case K.Digit5: return Key.Digit5; case K.P: return Key.P; case K.E: return Key.E; case K.O: return Key.O; case K.X: return Key.X; case K.H: return Key.H;
                default: return Key.F;
            }
        }
        public static bool Held(K k)
        {
            var kb = Keyboard.current; if (kb == null) return false;
            if (k == K.Shift) return kb.leftShiftKey.isPressed || kb.rightShiftKey.isPressed;
            return kb[Map(k)].isPressed;
        }
        public static bool Down(K k) { var kb = Keyboard.current; return kb != null && kb[Map(k)].wasPressedThisFrame; }
        public static Vector2 MouseDelta => Mouse.current != null ? Mouse.current.delta.ReadValue() : Vector2.zero;
        public static float Scroll => Mouse.current != null ? Mouse.current.scroll.ReadValue().y / 120f : 0f;
        public static bool Orbiting => Mouse.current != null && (Mouse.current.rightButton.isPressed || Mouse.current.leftButton.isPressed);
        public static bool LeftDown => Mouse.current != null && Mouse.current.leftButton.wasPressedThisFrame;
        public static bool RightDown => Mouse.current != null && Mouse.current.rightButton.wasPressedThisFrame;
        public static Vector2 MousePos => Mouse.current != null ? Mouse.current.position.ReadValue() : Vector2.zero;
#else
        static KeyCode Map(K k)
        {
            switch (k)
            {
                case K.W: return KeyCode.W; case K.A: return KeyCode.A; case K.S: return KeyCode.S; case K.D: return KeyCode.D;
                case K.Up: return KeyCode.UpArrow; case K.Down: return KeyCode.DownArrow; case K.Left: return KeyCode.LeftArrow; case K.Right: return KeyCode.RightArrow;
                case K.Shift: return KeyCode.LeftShift; case K.Space: return KeyCode.Space; case K.R: return KeyCode.R; case K.M: return KeyCode.M;
                case K.T: return KeyCode.T; case K.K: return KeyCode.K; case K.Digit1: return KeyCode.Alpha1; case K.Digit2: return KeyCode.Alpha2; case K.Digit3: return KeyCode.Alpha3; case K.Digit4: return KeyCode.Alpha4; case K.Digit5: return KeyCode.Alpha5; case K.P: return KeyCode.P; case K.E: return KeyCode.E; case K.O: return KeyCode.O; case K.X: return KeyCode.X; case K.H: return KeyCode.H;
                default: return KeyCode.F;
            }
        }
        public static bool Held(K k) => k == K.Shift ? (Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift)) : Input.GetKey(Map(k));
        public static bool Down(K k) => Input.GetKeyDown(Map(k));
        public static Vector2 MouseDelta => new Vector2(Input.GetAxis("Mouse X"), Input.GetAxis("Mouse Y")) * 10f;
        public static float Scroll => Input.mouseScrollDelta.y;
        public static bool Orbiting => Input.GetMouseButton(1) || Input.GetMouseButton(0);
        public static bool LeftDown => Input.GetMouseButtonDown(0);
        public static bool RightDown => Input.GetMouseButtonDown(1);
        public static Vector2 MousePos => Input.mousePosition;
#endif
    }
}
