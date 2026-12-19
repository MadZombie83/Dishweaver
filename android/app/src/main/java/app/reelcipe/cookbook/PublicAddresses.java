package app.reelcipe.cookbook;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.Arrays;
import java.util.List;

/** Public recipe/media fetches must not resolve to devices on the cook's network. */
final class PublicAddresses {
    interface Resolver { InetAddress[] lookup(String host) throws UnknownHostException; }
    private PublicAddresses() { }

    static List<InetAddress> resolve(String host, Resolver resolver) throws UnknownHostException {
        InetAddress[] addresses = resolver.lookup(host);
        if (addresses.length == 0) throw new UnknownHostException("No public address for this page");
        for (InetAddress address : addresses) if (!isPublic(address)) throw new UnknownHostException("This page resolves to a private or reserved address");
        return Arrays.asList(addresses);
    }

    static boolean isPublic(InetAddress address) {
        if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress() || address.isSiteLocalAddress() || address.isMulticastAddress()) return false;
        byte[] raw = address.getAddress();
        if (raw.length == 4) return publicV4(raw[0] & 255, raw[1] & 255, raw[2] & 255);
        if (raw.length != 16) return false;
        // Public NAT64 uses the embedded IPv4 destination; reject embedded LAN/loopback targets.
        boolean nat64 = raw[0] == 0 && (raw[1] & 255) == 0x64 && (raw[2] & 255) == 0xff && (raw[3] & 255) == 0x9b;
        for (int i = 4; i < 12 && nat64; i++) nat64 = raw[i] == 0;
        if (nat64) return publicV4(raw[12] & 255, raw[13] & 255, raw[14] & 255);
        // Global unicast only; exclude documentation, benchmarking and transition/tunnel ranges.
        if ((raw[0] & 0xe0) != 0x20) return false;
        if ((raw[0] & 255) == 0x20 && (raw[1] & 255) == 0x02) return false;
        if ((raw[0] & 255) == 0x20 && (raw[1] & 255) == 0x01) {
            int prefix = (raw[2] & 255) * 256 + (raw[3] & 255);
            if (prefix == 0 || prefix == 2 || prefix == 0xdb8 || (prefix & 0xfff0) == 0x10 || (prefix & 0xfff0) == 0x20) return false;
        }
        return true;
    }

    private static boolean publicV4(int a, int b, int c) {
        return !(a == 0 || a == 10 || a == 127 || a >= 224
            || a == 100 && b >= 64 && b <= 127
            || a == 169 && b == 254 || a == 172 && b >= 16 && b <= 31
            || a == 192 && (b == 168 || b == 0 && (c == 0 || c == 2) || b == 88 && c == 99)
            || a == 198 && (b == 18 || b == 19 || b == 51 && c == 100)
            || a == 203 && b == 0 && c == 113);
    }
}
