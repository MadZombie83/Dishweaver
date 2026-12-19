package app.reelcipe.cookbook;

import java.net.InetAddress;
import java.net.UnknownHostException;
import org.junit.Test;
import static org.junit.Assert.*;

public class PublicAddressesTest {
    @Test public void refusesResolvedPrivateAndReservedDestinations() throws Exception {
        for (String ip : new String[] { "0.0.0.0", "10.1.2.3", "100.64.1.2", "127.0.0.1", "169.254.169.254", "172.16.0.1", "192.168.0.1", "192.0.2.4", "198.18.0.1", "203.0.113.1", "224.0.0.1", "255.255.255.255", "::", "::1", "fc00::1", "fd12::1", "fe80::1", "2001:db8::1", "64:ff9b::7f00:1", "64:ff9b::c0a8:1" }) {
            assertFalse(ip, PublicAddresses.isPublic(InetAddress.getByName(ip)));
        }
    }
    @Test public void allowsPublicIpv4Ipv6AndNat64() throws Exception {
        for (String ip : new String[] { "1.1.1.1", "8.8.8.8", "2606:4700:4700::1111", "2001:4860:4860::8888", "64:ff9b::808:808" }) assertTrue(ip, PublicAddresses.isPublic(InetAddress.getByName(ip)));
    }
    @Test public void dnsPolicyChecksEveryAddressAndDoesNotReresolveCheckedResults() throws Exception {
        try { PublicAddresses.resolve("recipe.example", host -> new InetAddress[] { InetAddress.getByName("8.8.8.8"), InetAddress.getByName("192.168.1.1") }); fail("Allowed mixed public/private DNS"); } catch (UnknownHostException expected) { }
        int[] calls = { 0 };
        java.util.List<InetAddress> pinned = PublicAddresses.resolve("recipe.example", host -> { calls[0]++; return new InetAddress[] { InetAddress.getByName("8.8.8.8") }; });
        assertEquals(1, calls[0]); assertEquals("8.8.8.8", pinned.get(0).getHostAddress());
    }
}
