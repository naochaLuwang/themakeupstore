package com.themakeupstorewangkhei.twa;

import org.junit.Test;
import static org.junit.Assert.*;
import com.google.android.play.core.install.model.UpdateAvailability;

public class PlayUpdateEligibilityTest {
    @Test public void offersOnlyAvailableUpdatesAllowedByPlay() {
        assertTrue(MainActivity.shouldOfferImmediateUpdate(UpdateAvailability.UPDATE_AVAILABLE, true));
        assertFalse(MainActivity.shouldOfferImmediateUpdate(UpdateAvailability.UPDATE_AVAILABLE, false));
        assertFalse(MainActivity.shouldOfferImmediateUpdate(UpdateAvailability.UPDATE_NOT_AVAILABLE, true));
        assertFalse(MainActivity.shouldOfferImmediateUpdate(UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS, true));
    }
}
