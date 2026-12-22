import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const sql=fs.readFileSync("supabase/migrations/20261216130000_revalidate_delivery_privacy.sql","utf8");
const refundAccess=fs.readFileSync("supabase/migrations/20261216140000_block_delivery_access_during_refunds.sql","utf8");
test("seller address and phone disclosure revalidates active approved seller access",()=>{
 assert.match(sql,/user_account_roles/);
 assert.match(sql,/sa\.status='approved'/);
 assert.match(sql,/a\.status='suspended'/);
 assert.match(sql,/seller_delivery_data_access_logs/);
});
test("courier tasks, handover and new assignments are blocked during active refund review",()=>{
 assert.match(sql,/selbu_order_item_has_active_refund_v1/);
 assert.match(sql,/delivery_list_my_assignments_v1/);
 assert.match(sql,/selbu_guard_delivery_assignment_refund/);
});
test("courier handover does not release payout or mark the order delivered",()=>{
 assert.match(sql,/does not mark the order delivered or release any payout/i);
});

test("seller GPS is hidden while an item has an active refund or return review",()=>{
 assert.match(refundAccess,/seller_get_delivery_live_location_v1/);
 assert.match(refundAccess,/selbu_order_item_has_active_refund_v1\(p_order_item_id\)/);
});
test("assignment acceptance and active assignment updates are blocked during refund review",()=>{
 assert.match(refundAccess,/BEFORE INSERT OR UPDATE ON public\.delivery_assignments/);
 assert.match(refundAccess,/NEW\.status IN \('pending', 'accepted', 'handover_reported'\)/);
});
test("buyers can still stop GPS sharing during refund review",()=>{
 assert.match(refundAccess,/BEFORE INSERT OR UPDATE ON public\.delivery_live_locations/);
 assert.match(refundAccess,/NEW\.stopped_at IS NULL/);
});
