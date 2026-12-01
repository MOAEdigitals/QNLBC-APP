package com.qnlbc.churchapp;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void load() {
        registerPlugin(OfflineLibraryPlugin.class);
        super.load();
    }
}
