export class ZkProverService {
    static async fetchLeaves(jwtToken) {
        try {
            const response = await fetch('http://100.126.72.9:8088/api/gateway/trade/merkle-leaves/', {
                headers: { 'Authorization': `Bearer ${jwtToken}` }
            });
            const data = await response.json();
            return {
                leaves: data.leaves || [],
                mappings: data.mappings || {}
            };
        } catch (error) {
            console.error("❌ Eroare fetchLeaves:", error);
            return { leaves: [], mappings: {} };
        }
    }
}